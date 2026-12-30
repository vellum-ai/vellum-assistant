import { t } from "@/i18n";

import { translateDynamicConversationError } from "@/domains/chat/utils/conversation-error-dynamic";

/**
 * Conversation-error copy. Static categories map directly. Sentences that
 * name a provider, profile, or connection are recovered from the daemon's
 * English text, because that text is what gets stored and replayed to the
 * model. A sentence that still carries a raw provider detail stays English.
 */
const CONVERSATION_ERROR_KEYS = {
  web_search_ordering: "chat:conversationErrors.web_search_ordering",
  stale_web_search_content: "chat:conversationErrors.stale_web_search_content",
  history_user_terminal: "chat:conversationErrors.history_user_terminal",
  tool_ordering: "chat:conversationErrors.tool_ordering",
  image_dimensions_too_large:
    "chat:conversationErrors.image_dimensions_too_large",
  image_unprocessable: "chat:conversationErrors.image_unprocessable",
  image_media_type_mismatch:
    "chat:conversationErrors.image_media_type_mismatch",
  image_unsupported_format: "chat:conversationErrors.image_unsupported_format",
  provider_network_error: "chat:conversationErrors.provider_network_error",
  empty_request_messages: "chat:conversationErrors.empty_request_messages",
  credits_exhausted: "chat:conversationErrors.credits_exhausted",
  provider_billing: "chat:conversationErrors.provider_billing",
  daily_limit_reached: "chat:conversationErrors.daily_limit_reached",
  free_tier_daily_limit_reached:
    "chat:conversationErrors.free_tier_daily_limit_reached",
  rate_limit: "chat:conversationErrors.rate_limit",
  managed_usage_limit: "chat:conversationErrors.managed_usage_limit",
  managed_key_invalid: "chat:conversationErrors.managed_key_invalid",
  provider_overloaded: "chat:conversationErrors.provider_overloaded",
  provider_server_error: "chat:conversationErrors.provider_server_error",
  provider_model_not_found: "chat:conversationErrors.provider_model_not_found",
  context_too_large: "chat:conversationErrors.context_too_large",
  vision_not_supported: "chat:conversationErrors.vision_not_supported",
  request_shape_unsupported:
    "chat:conversationErrors.request_shape_unsupported",
  provider_network: "chat:conversationErrors.provider_network",
  provider_timeout: "chat:conversationErrors.provider_timeout",
  stream_corruption: "chat:conversationErrors.stream_corruption",
  session_aborted: "chat:conversationErrors.session_aborted",
  budget_yield_unrecovered: "chat:conversationErrors.budget_yield_unrecovered",
} as const;

export type ConversationErrorCategory = keyof typeof CONVERSATION_ERROR_KEYS;

export function isStaticConversationErrorCategory(
  category: string,
): category is ConversationErrorCategory {
  return Object.prototype.hasOwnProperty.call(CONVERSATION_ERROR_KEYS, category);
}

/** Catalog copy for a static category, or undefined when the sentence is dynamic. */
export function conversationErrorCopy(
  category: string | undefined,
): string | undefined {
  if (category === undefined || !isStaticConversationErrorCategory(category)) {
    return undefined;
  }
  return t(CONVERSATION_ERROR_KEYS[category]);
}

/**
 * Static category first, then a known English template. `fallback` is the
 * daemon sentence and is returned unchanged when neither applies.
 */
export function localizeConversationError(
  category: string | undefined,
  fallback: string,
): string {
  return (
    conversationErrorCopy(category) ??
    translateDynamicConversationError(fallback) ??
    fallback
  );
}

/**
 * History rows only have the stored English sentence. A static category
 * replaces it outright. A parameterized sentence is translated when it
 * matches a known template.
 */
export function localizeStoredConversationError(
  category: string | undefined,
  text: string,
): string | undefined {
  return (
    conversationErrorCopy(category) ?? translateDynamicConversationError(text)
  );
}
