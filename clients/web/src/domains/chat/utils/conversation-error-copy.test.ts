import { afterEach, describe, expect, test } from "bun:test";

import { changeLocale } from "@/i18n";
import {
  conversationErrorCopy,
  localizeConversationError,
} from "@/domains/chat/utils/conversation-error-copy";
import { translateDynamicConversationError } from "@/domains/chat/utils/conversation-error-dynamic";

describe("conversationErrorCopy", () => {
  afterEach(async () => {
    await changeLocale("en");
  });

  test("returns catalog copy for a static category", () => {
    expect(conversationErrorCopy("rate_limit")).toBe(
      "You are being rate limited by the AI provider. Please try again in a moment.",
    );
  });

  test("leaves dynamic categories and missing categories on the daemon sentence", () => {
    expect(conversationErrorCopy("provider_api_error")).toBeUndefined();
    expect(conversationErrorCopy(undefined)).toBeUndefined();
    expect(
      localizeConversationError(
        "provider_api_error",
        "The AI provider rejected the request (HTTP 400)",
      ),
    ).toBe("The AI provider rejected the request (HTTP 400)");
  });

  test("translates credential and connection sentences without dropping names", async () => {
    const personal =
      'Your personal Anthropic API key for profile "personal" (connection "my-anthropic") was rejected by Anthropic. Update that key in Settings → Models & Services.';
    const lookup =
      'Provider connection "deleted-connection" (used by profile "custom-fast") no longer exists. Pick a provider in Settings → Models & Services.';
    const missing =
      "No provider connection is configured. Ask me to set one up right here, or add an API key in Settings → Models & Services.";
    expect(translateDynamicConversationError(personal)).toBe(personal);
    expect(translateDynamicConversationError(lookup)).toBe(lookup);
    expect(translateDynamicConversationError(missing)).toBe(missing);
    expect(
      translateDynamicConversationError(
        "The AI provider rejected the request (HTTP 400): bad image",
      ),
    ).toBeUndefined();

    await changeLocale("zh");
    expect(translateDynamicConversationError(personal)).toBe(
      "你的个人 Anthropic API 密钥（配置“personal”，连接“my-anthropic”）被 Anthropic 拒绝。请在“设置”→“模型与服务”中更新该密钥。",
    );
    expect(translateDynamicConversationError(lookup)).toContain(
      "deleted-connection",
    );
    expect(translateDynamicConversationError(lookup)).toContain("custom-fast");
    expect(translateDynamicConversationError(missing)).toContain("尚未配置提供商连接");
  });

  test("follows the active locale", async () => {
    await changeLocale("zh");
    expect(conversationErrorCopy("credits_exhausted")).toBe(
      "你的额度已用完。请在“设置”→“账单”中添加额度后继续。",
    );
    await changeLocale("zh-TW");
    expect(conversationErrorCopy("credits_exhausted")).toBe(
      "你的額度已用完。請在「設定」→「帳單」中新增額度後繼續。",
    );
  });
});
