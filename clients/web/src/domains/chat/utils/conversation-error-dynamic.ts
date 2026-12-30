import { t } from "@/i18n";

/**
 * Parameterized conversation errors. The daemon stores the English sentence
 * (it is replayed to the model). These patterns recover the names from that
 * sentence and render it in the active locale. A sentence that does not match
 * stays English.
 */
const KEYS = {
  personalApiKeyRejected: "chat:conversationErrors.personalApiKeyRejected",
  subscriptionLoginRejected:
    "chat:conversationErrors.subscriptionLoginRejected",
  endpointAuthRequired: "chat:conversationErrors.endpointAuthRequired",
  apiKeyMissingTarget: "chat:conversationErrors.apiKeyMissingTarget",
  apiKeyMissingInference: "chat:conversationErrors.apiKeyMissingInference",
  attributionBoth: "chat:conversationErrors.attributionBoth",
  attributionProfile: "chat:conversationErrors.attributionProfile",
  attributionConnection: "chat:conversationErrors.attributionConnection",
  connectionNamed: "chat:conversationErrors.connectionNamed",
  connectionGeneric: "chat:conversationErrors.connectionGeneric",
  usedByProfile: "chat:conversationErrors.usedByProfile",
  connectionLookupFailed: "chat:conversationErrors.connectionLookupFailed",
  connectionNotFound: "chat:conversationErrors.connectionNotFound",
  connectionProviderMismatch:
    "chat:conversationErrors.connectionProviderMismatch",
  connectionMissing: "chat:conversationErrors.connectionMissing",
  connectionUnroutableModel:
    "chat:conversationErrors.connectionUnroutableModel",
  connectionAdapterUnavailable:
    "chat:conversationErrors.connectionAdapterUnavailable",
  connectionMissingCredential:
    "chat:conversationErrors.connectionMissingCredential",
  connectionPlatformUnavailable:
    "chat:conversationErrors.connectionPlatformUnavailable",
  connectionPlatformLogin: "chat:conversationErrors.connectionPlatformLogin",
  modelNamed: "chat:conversationErrors.modelNamed",
  modelGeneric: "chat:conversationErrors.modelGeneric",
  connectionWhereNamed: "chat:conversationErrors.connectionWhereNamed",
  connectionWhereGeneric: "chat:conversationErrors.connectionWhereGeneric",
  connectionModelIncompatible:
    "chat:conversationErrors.connectionModelIncompatible",
} as const;

const FIX = "Settings → Models & Services";

function attribution(target: string): string | undefined {
  if (target === "") {
    return "";
  }
  const both = target.match(
    /^ for profile "([^"]*)" \(connection "([^"]*)"\)$/,
  );
  if (both?.[1] !== undefined && both[2] !== undefined) {
    return t(KEYS.attributionBoth, {
      profile: both[1],
      connection: both[2],
    });
  }
  const profile = target.match(/^ for profile "([^"]*)"$/);
  if (profile?.[1] !== undefined) {
    return t(KEYS.attributionProfile, { profile: profile[1] });
  }
  const connection = target.match(/^ for connection "([^"]*)"$/);
  if (connection?.[1] !== undefined) {
    return t(KEYS.attributionConnection, { connection: connection[1] });
  }
  return undefined;
}

function between(
  message: string,
  prefix: string,
  suffix: string,
): string | undefined {
  if (!message.startsWith(prefix) || !message.endsWith(suffix)) {
    return undefined;
  }
  return message.slice(prefix.length, message.length - suffix.length);
}

function usedBy(clause: string | undefined): string | undefined {
  if (clause === undefined) {
    return "";
  }
  const profile = clause.match(/^ \(used by profile "([^"]*)"\)$/);
  if (profile?.[1] === undefined) {
    return undefined;
  }
  return t(KEYS.usedByProfile, { profile: profile[1] });
}

function namedConnection(phrase: string): string | undefined {
  if (phrase === "The provider connection") {
    return t(KEYS.connectionGeneric);
  }
  const named = phrase.match(/^Provider connection "([^"]*)"$/);
  if (named?.[1] === undefined) {
    return undefined;
  }
  return t(KEYS.connectionNamed, { connection: named[1] });
}

function connectionSentence(
  message: string,
  predicate: string,
  key: (typeof KEYS)[keyof typeof KEYS],
): string | undefined {
  const match = message.match(
    new RegExp(
      `^(Provider connection "([^"]*)"|The provider connection)( \\(used by profile "([^"]*)"\\))? ${predicate}$`,
    ),
  );
  if (!match) {
    return undefined;
  }
  const connection = namedConnection(match[1] ?? "");
  const profileClause = usedBy(match[3]);
  if (connection === undefined || profileClause === undefined) {
    return undefined;
  }
  return t(key, { connection, usedBy: profileClause });
}

/** Translated sentence, or undefined when `message` is not a known template. */
export function translateDynamicConversationError(
  message: string,
): string | undefined {
  if (
    message ===
    `No API key configured for inference. Add one in ${FIX} to start chatting.`
  ) {
    return t(KEYS.apiKeyMissingInference);
  }

  const missingTarget = between(
    message,
    "No API key configured",
    `. Add one in ${FIX} to start chatting.`,
  );
  if (missingTarget !== undefined) {
    const target = attribution(missingTarget);
    if (target) {
      return t(KEYS.apiKeyMissingTarget, { target });
    }
  }

  const credential = translateCredential(message);
  if (credential !== undefined) {
    return credential;
  }
  return translateConnection(message);
}

function translateCredential(message: string): string | undefined {
  const personalSuffix = `. Update that key in ${FIX}.`;
  const personalBody = between(message, "Your personal ", personalSuffix);
  if (personalBody !== undefined) {
    const marker = " was rejected by ";
    const at = personalBody.lastIndexOf(marker);
    if (at >= 0) {
      const provider = personalBody.slice(at + marker.length);
      const head = " API key";
      if (provider.length > 0 && personalBody.startsWith(provider + head)) {
        const target = attribution(
          personalBody.slice(provider.length + head.length, at),
        );
        if (target !== undefined) {
          return t(KEYS.personalApiKeyRejected, { provider, target });
        }
      }
    }
  }

  const subscriptionSuffix = `. Reconnect that account in ${FIX}.`;
  const subscriptionBody = between(message, "Your ", subscriptionSuffix);
  if (subscriptionBody !== undefined) {
    const marker = " subscription login";
    const rejected = " was rejected by ";
    const at = subscriptionBody.lastIndexOf(rejected);
    if (at >= 0) {
      const provider = subscriptionBody.slice(at + rejected.length);
      if (
        provider.length > 0 &&
        subscriptionBody.startsWith(provider + marker)
      ) {
        const target = attribution(
          subscriptionBody.slice(provider.length + marker.length, at),
        );
        if (target !== undefined) {
          return t(KEYS.subscriptionLoginRejected, { provider, target });
        }
      }
    }
  }

  const endpointSuffix = `. Configure authentication for that endpoint in ${FIX}.`;
  const endpointBody = between(
    message,
    "The ",
    ` requires authentication, but that connection is configured without credentials${endpointSuffix}`,
  );
  if (endpointBody !== undefined) {
    const marker = " endpoint";
    const at = endpointBody.lastIndexOf(marker);
    if (at > 0) {
      const provider = endpointBody.slice(0, at);
      const target = attribution(endpointBody.slice(at + marker.length));
      if (provider.length > 0 && target !== undefined) {
        return t(KEYS.endpointAuthRequired, { provider, target });
      }
    }
  }

  return undefined;
}

function translateConnection(message: string): string | undefined {
  const lookup = connectionSentence(
    message,
    `couldn't be read from the connections database\\. Restart the assistant, then check ${escapeRegExp(FIX)}\\.`,
    KEYS.connectionLookupFailed,
  );
  if (lookup) {
    return lookup;
  }
  const missing = connectionSentence(
    message,
    `no longer exists\\. Pick a provider in ${escapeRegExp(FIX)}\\.`,
    KEYS.connectionNotFound,
  );
  if (missing) {
    return missing;
  }
  const mismatch = connectionSentence(
    message,
    `is bound to a different provider than the profile declares\\. Update the profile's connection in ${escapeRegExp(FIX)}\\.`,
    KEYS.connectionProviderMismatch,
  );
  if (mismatch) {
    return mismatch;
  }
  const credential = connectionSentence(
    message,
    `has no stored credential\\. Add an API key or reconnect it in ${escapeRegExp(FIX)}\\.`,
    KEYS.connectionMissingCredential,
  );
  if (credential) {
    return credential;
  }
  const platformDown = connectionSentence(
    message,
    "is unavailable\\. If this persists, the platform credential may need to be re-provisioned on the Vellum platform\\.",
    KEYS.connectionPlatformUnavailable,
  );
  if (platformDown) {
    return platformDown;
  }
  const platformLogin = connectionSentence(
    message,
    `requires a Vellum platform login\\. Log in, or pick a different provider in ${escapeRegExp(FIX)}\\.`,
    KEYS.connectionPlatformLogin,
  );
  if (platformLogin) {
    return platformLogin;
  }

  const adapter = message.match(
    /^(Provider connection "([^"]*)"|The provider connection)( \(used by profile "([^"]*)"\))? could not serve model "([^"]*)"\. This model is only available on the Vellum GPU route and was not sent through another provider\.$/,
  );
  if (adapter) {
    const connection = namedConnection(adapter[1] ?? "");
    const profileClause = usedBy(adapter[3]);
    if (
      connection !== undefined &&
      profileClause !== undefined &&
      adapter[5] !== undefined
    ) {
      return t(KEYS.connectionAdapterUnavailable, {
        connection,
        usedBy: profileClause,
        model: adapter[5],
      });
    }
  }

  const unroutable = message.match(
    /^The model "([^"]*)"( \(used by profile "([^"]*)"\))? isn't served by the Vellum managed route\. Pick a model from the Vellum catalog, or choose a concrete provider in Settings → Models & Services\.$/,
  );
  if (unroutable?.[1] !== undefined) {
    const profileClause = usedBy(unroutable[2]);
    if (profileClause !== undefined) {
      return t(KEYS.connectionUnroutableModel, {
        model: unroutable[1],
        usedBy: profileClause,
      });
    }
  }

  const noConnection = message.match(
    /^No provider connection is configured( \(used by profile "([^"]*)"\))?\. Ask me to set one up right here, or add an API key in Settings → Models & Services\.$/,
  );
  if (noConnection) {
    const profileClause = usedBy(noConnection[1]);
    if (profileClause !== undefined) {
      return t(KEYS.connectionMissing, { usedBy: profileClause });
    }
  }

  const incompatible = message.match(
    /^((?:Model "[^"]*")|(?:The requested model)) isn't available on ((?:connection "[^"]*")|(?:the configured connection))( \(used by profile "[^"]*"\))?\. Pick a different model or connection in Settings → Models & Services\.$/,
  );
  if (incompatible?.[1] !== undefined && incompatible[2] !== undefined) {
    const modelName = incompatible[1].match(/^Model "([^"]*)"$/);
    const model = modelName?.[1]
      ? t(KEYS.modelNamed, { model: modelName[1] })
      : t(KEYS.modelGeneric);
    const whereName = incompatible[2].match(/^connection "([^"]*)"$/);
    const where = whereName?.[1]
      ? t(KEYS.connectionWhereNamed, { connection: whereName[1] })
      : t(KEYS.connectionWhereGeneric);
    const profileClause = usedBy(incompatible[3]);
    if (profileClause !== undefined) {
      return t(KEYS.connectionModelIncompatible, {
        model,
        where,
        usedBy: profileClause,
      });
    }
  }

  return undefined;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
