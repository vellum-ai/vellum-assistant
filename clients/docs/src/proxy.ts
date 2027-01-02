import { isbot } from "isbot";
import { NextRequest, NextResponse } from "next/server";

/**
 * Counterpart of the platform marketing proxy (vellum-assistant-platform
 * `web/src/proxy.ts`) for /docs: page_view logging without any visitor
 * identifier. The page_view JSON contract is parsed downstream (BigQuery log
 * sink + dbt `stg_marketing_events__requests`); field names must not change.
 *
 * NEXT.JS MIDDLEWARE WORKAROUND: `request.nextUrl.hostname` returns the server
 * bind address (0.0.0.0) behind a reverse proxy (GKE L7 load balancer), not the
 * public hostname, so all host-based checks in this file read the Host header
 * directly. See https://github.com/vercel/next.js/issues/37536.
 */

const APEX_DOMAIN = "vellum.ai";
const VELLUM_COOKIE_DOMAIN = ".vellum.ai";

function isVellumDomain(host: string): boolean {
  return host === APEX_DOMAIN || host.endsWith(`.${APEX_DOMAIN}`);
}

/**
 * Identifiers that browsers may still hold for vellum.ai. The site sets and
 * reads none of them. `web/src/lib/marketing/expire-tracking-cookies.ts` in
 * vellum-assistant-platform keeps the same list for the website.
 */
const TRACKING_COOKIE_PATTERN =
  /^(?:vellum_vid|vellum_utm|vellum_utm_sync|vellum_onboarding_campaign|vellum_download_id|referral_code|_fbp|_fbc|_ga|_ga_[A-Z0-9]+|_gid|_gat\w*|_gac_\w+|_gcl_\w+|_twpid|_twsid|_twclid|_uet\w+|_ttp|_tt_\w+|li_fat_id|li_giant|ln_or|signals-sdk-user-id|signals-sdk-session-id)$/;

const UTM_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

function buildUTMPayload(request: NextRequest): Record<string, string> | null {
  const params = request.nextUrl.searchParams;
  const utmValues: Record<string, string> = {};
  for (const key of UTM_PARAMS) {
    const value = params.get(key);
    if (value) {
      utmValues[key] = value;
    }
  }

  if (Object.keys(utmValues).length === 0) {
    return null;
  }

  // Backfill utm_medium for known AI sources when only utm_source is present
  if (utmValues.utm_source && !utmValues.utm_medium) {
    const src = utmValues.utm_source.toLowerCase();
    if (
      src.includes("chatgpt") ||
      src.includes("openai") ||
      src.includes("claude") ||
      src.includes("anthropic") ||
      src.includes("perplexity") ||
      src.includes("gemini") ||
      src.includes("copilot") ||
      src.includes("grok") ||
      src.includes("deepseek") ||
      src.includes("meta-ai") ||
      src.includes("meta ai")
    ) {
      utmValues.utm_medium = "geo";
    }
  }

  return utmValues;
}

/**
 * Paid click IDs appended by ad platforms when auto-tagging is enabled.
 * A URL with one of these, even without explicit utm_* params, is paid traffic.
 */
const PAID_CLICK_IDS: ReadonlyArray<{
  params: readonly string[];
  source: string;
  medium: string;
}> = [
  { params: ["gclid", "gbraid", "wbraid"], source: "google", medium: "cpc" },
  { params: ["msclkid"], source: "bing", medium: "cpc" },
  { params: ["fbclid"], source: "facebook", medium: "paid_social" },
  { params: ["li_fat_id"], source: "linkedin", medium: "paid_social" },
  { params: ["twclid"], source: "x", medium: "paid_social" },
  { params: ["ttclid"], source: "tiktok", medium: "paid_social" },
];

function inferUTMFromClickIds(
  request: NextRequest,
): Record<string, string> | null {
  const searchParams = request.nextUrl.searchParams;
  for (const rule of PAID_CLICK_IDS) {
    for (const param of rule.params) {
      // Nonempty only: a bare `?gclid=` is not evidence of a paid click.
      if (searchParams.get(param)) {
        return {
          utm_source: rule.source,
          utm_medium: rule.medium,
        };
      }
    }
  }
  return null;
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function hostMatchesAny(host: string, domains: readonly string[]): boolean {
  return domains.some((domain) => hostMatches(host, domain));
}

// Google search spans ccTLDs (google.com, google.co.uk, google.de, ...), so a
// suffix match against a fixed domain can't cover it. Require "google" to be
// the registrable label: the suffix must be a bare TLD (com, de, fr, ...) or a
// known second-level country form (co.uk, com.au, ...). This rejects
// lookalikes (notgoogle.com), embedded brands (google.com.evil.org), and
// third-party registrable domains carrying a google label (google.example.org).
const GOOGLE_SEARCH_HOST =
  /(^|\.)google\.(com|cat|[a-z]{2}|(co|com)\.[a-z]{2})$/;

function inferUTMFromReferrer(
  request: NextRequest,
): Record<string, string> | null {
  const referrer = request.headers.get("referer") || "";
  if (!referrer) {
    return null;
  }

  let host = "";
  try {
    // hostname, not host: an explicit port would defeat the exact/suffix
    // matches below.
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }

  // Don't infer for same-site navigation
  const currentHost =
    request.headers.get("host")?.split(":")[0]?.replace(/^www\./, "") ?? "";
  const refHost = host.replace(/^www\./, "");
  if (refHost === currentHost) {
    return null;
  }

  let source: string | undefined;
  let medium: string | undefined;

  // Search engines
  if (
    GOOGLE_SEARCH_HOST.test(host) &&
    !hostMatches(host, "gemini.google.com")
  ) {
    source = "google";
    medium = "organic";
  } else if (
    hostMatches(host, "bing.com") &&
    !hostMatches(host, "copilot.bing.com")
  ) {
    source = "bing";
    medium = "organic";
  } else if (hostMatches(host, "duckduckgo.com")) {
    source = "duckduckgo";
    medium = "organic";
  } else if (hostMatches(host, "search.yahoo.com")) {
    source = "yahoo";
    medium = "organic";
  } else if (hostMatches(host, "baidu.com")) {
    source = "baidu";
    medium = "organic";
  } else if (hostMatches(host, "search.brave.com")) {
    source = "brave";
    medium = "organic";
  } else if (hostMatches(host, "kagi.com")) {
    source = "kagi";
    medium = "organic";
  } else if (hostMatches(host, "ecosia.org")) {
    source = "ecosia";
    medium = "organic";
  } else if (hostMatches(host, "yandex.ru") || hostMatches(host, "yandex.com")) {
    source = "yandex";
    medium = "organic";
  }
  // AI engines (GEO = generative engine optimization)
  else if (
    hostMatchesAny(host, ["chat.openai.com", "chatgpt.com", "r.openai.com"])
  ) {
    source = "chatgpt";
    medium = "geo";
  } else if (hostMatchesAny(host, ["claude.ai", "anthropic.com"])) {
    source = "claude";
    medium = "geo";
  } else if (hostMatches(host, "perplexity.ai")) {
    source = "perplexity";
    medium = "geo";
  } else if (hostMatches(host, "gemini.google.com")) {
    source = "gemini";
    medium = "geo";
  } else if (
    hostMatchesAny(host, ["copilot.microsoft.com", "copilot.bing.com"])
  ) {
    source = "copilot";
    medium = "geo";
  } else if (hostMatches(host, "grok.com")) {
    source = "grok";
    medium = "geo";
  } else if (hostMatches(host, "deepseek.com")) {
    source = "deepseek";
    medium = "geo";
  } else if (hostMatches(host, "meta.ai")) {
    source = "meta-ai";
    medium = "geo";
  }
  // Social
  else if (hostMatchesAny(host, ["x.com", "twitter.com", "t.co"])) {
    source = "x";
    medium = "social";
  } else if (
    hostMatches(host, "linkedin.com") ||
    // LinkedIn's link shortener and Android app referrer
    host === "lnkd.in" ||
    host === "com.linkedin.android"
  ) {
    source = "linkedin";
    medium = "social";
  } else if (hostMatchesAny(host, ["facebook.com", "instagram.com"])) {
    source = "facebook";
    medium = "social";
  } else if (hostMatches(host, "youtube.com")) {
    source = "youtube";
    medium = "social";
  } else if (hostMatches(host, "reddit.com")) {
    source = "reddit";
    medium = "social";
  } else if (hostMatches(host, "tiktok.com")) {
    source = "tiktok";
    medium = "social";
  } else if (hostMatches(host, "threads.net")) {
    source = "threads";
    medium = "social";
  } else if (hostMatches(host, "bsky.app")) {
    source = "bluesky";
    medium = "social";
  } else if (hostMatches(host, "news.ycombinator.com")) {
    source = "hackernews";
    medium = "social";
  } else if (hostMatches(host, "producthunt.com")) {
    source = "producthunt";
    medium = "social";
  } else if (hostMatches(host, "github.com")) {
    source = "github";
    medium = "referral";
  } else if (
    hostMatches(host, "teams.microsoft.com") ||
    hostMatches(host, "teams.cdn.office.net")
  ) {
    source = "teams";
    medium = "referral";
  }
  // Generic referral
  else {
    source = refHost;
    medium = "referral";
  }

  if (!source) {
    return null;
  }

  return {
    utm_source: source,
    utm_medium: medium!,
  };
}

/**
 * Docs page paths only: exclude API routes, the agent-markdown mirror, and
 * file-like paths (static assets, `.md` variants, sitemap.xml, llms.txt).
 */
function isPagePath(pathname: string): boolean {
  if (pathname !== "/docs" && !pathname.startsWith("/docs/")) {
    return false;
  }
  if (pathname === "/docs/api" || pathname.startsWith("/docs/api/")) {
    return false;
  }
  if (pathname === "/docs/_md" || pathname.startsWith("/docs/_md/")) {
    return false;
  }
  if (pathname.startsWith("/docs/_next/")) {
    return false;
  }
  const lastSegment = pathname.split("/").at(-1) ?? "";
  return !lastSegment.includes(".");
}

function isPrefetch(request: NextRequest): boolean {
  if (request.headers.has("Next-Router-Prefetch")) {
    return true;
  }
  // Next 16's segment cache prefetches with one request per route segment,
  // carrying this header instead of Next-Router-Prefetch.
  if (request.headers.has("Next-Router-Segment-Prefetch")) {
    return true;
  }
  const secPurpose = request.headers.get("Sec-Purpose") ?? "";
  const purpose = request.headers.get("Purpose") ?? "";
  return secPurpose.includes("prefetch") || purpose.includes("prefetch");
}

/**
 * The referring page without its query string or fragment, which can hold
 * identifiers. Vellum account pages are blank: a password-reset path holds a
 * token.
 */
function sanitizedReferrer(request: NextRequest): string {
  const referrer =
    (request.headers.get("referer") ?? "").split(/[?#]/, 1)[0] ?? "";
  return /^https?:\/\/[^/]+\/+account(?:\/|$)/i.test(referrer) ? "" : referrer;
}

function emitPageViewLog(
  request: NextRequest,
  userAgent: string,
  pathname: string,
  attribution: EntryAttribution | null,
): void {
  const isBot = isbot(userAgent);
  const entry: Record<string, string | boolean> = {
    source: "marketing",
    event: "page_view",
    vid: "",
    path: pathname,
    referrer: sanitizedReferrer(request),
    timestamp: new Date().toISOString(),
    is_bot: isBot,
  };
  if (isBot) {
    // dbt names agents from these. Browser rows omit them.
    entry.user_agent = userAgent;
    entry.accept = request.headers.get("accept") || "";
  }
  if (attribution) {
    for (const key of UTM_PARAMS) {
      if (attribution.payload[key]) {
        entry[key] = attribution.payload[key];
      }
    }
    entry.utm_resolution = attribution.resolution;
  }
  console.info(JSON.stringify(entry));
}

/** Expire every tracking cookie the browser sent, on both possible scopes. */
function expireTrackingCookies(
  request: NextRequest,
  host: string,
  response: Response,
): void {
  for (const { name } of request.cookies.getAll()) {
    if (!TRACKING_COOKIE_PATTERN.test(name)) {
      continue;
    }
    const expired = `${name}=; Path=/; Max-Age=0; SameSite=Lax; Secure`;
    response.headers.append("Set-Cookie", expired);
    if (isVellumDomain(host)) {
      response.headers.append(
        "Set-Cookie",
        `${expired}; Domain=${VELLUM_COOKIE_DOMAIN}`,
      );
    }
  }
}

type EntryAttribution = {
  payload: Record<string, string>;
  /** How utm_source/utm_medium were determined for this entry. */
  resolution: "explicit" | "click_id" | "referrer";
};

/**
 * Resolve the attribution for this request: explicit UTM params win, then
 * paid click IDs (gclid, fbclid, etc.), then referrer inference. Merged
 * payloads keep explicit params (e.g. utm_campaign) on top of inferred
 * source/medium.
 */
function resolveEntryAttribution(
  request: NextRequest,
): EntryAttribution | null {
  const explicit = buildUTMPayload(request);
  if (explicit?.utm_source) {
    // Explicit source always wins (last-touch for paid campaigns)
    return { payload: explicit, resolution: "explicit" };
  }

  const clickIdPayload = inferUTMFromClickIds(request);
  if (clickIdPayload) {
    return {
      payload: explicit ? { ...clickIdPayload, ...explicit } : clickIdPayload,
      resolution: "click_id",
    };
  }

  const inferred = inferUTMFromReferrer(request);

  // Explicit UTM params without source (e.g. just ?utm_campaign=...): use
  // referrer inference to fill in source/medium when available
  if (explicit) {
    return {
      payload: inferred ? { ...inferred, ...explicit } : explicit,
      resolution: inferred ? "referrer" : "explicit",
    };
  }

  if (!inferred) {
    return null;
  }
  return { payload: inferred, resolution: "referrer" };
}

export function proxy(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0] ?? "";
  const rawPathname = request.nextUrl.pathname;

  // skipMiddlewareUrlNormalize keeps the pathname percent-encoded, so decode
  // once up front: the exclusion checks and the logged path must agree, or an
  // encoded mirror path like /docs/%5Fmd/... would slip past the /docs/_md
  // exclusion and log a phantom page_view.
  let pathname: string;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch {
    pathname = rawPathname;
  }

  const response = NextResponse.next();
  expireTrackingCookies(request, host, response);

  const userAgent = request.headers.get("user-agent") || "";
  if (
    request.method === "GET" &&
    isPagePath(pathname) &&
    !isPrefetch(request)
  ) {
    emitPageViewLog(
      request,
      userAgent,
      pathname,
      resolveEntryAttribution(request),
    );
  }
  return response;
}

export const config = {
  matcher: ["/docs/:path*"],
};
