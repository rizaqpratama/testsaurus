import { describe, expect, it } from 'vitest';
import { extractGoogleChatSpaceHint, validateGoogleChatWebhookUrl } from './test-run-notifications';

const VALID_WEBHOOK =
  'https://chat.googleapis.com/v1/spaces/AAAAIGq4m5c/messages?key=abc123&token=xyz789';

describe('validateGoogleChatWebhookUrl', () => {
  it('accepts a valid Google Chat incoming webhook URL', () => {
    expect(validateGoogleChatWebhookUrl(VALID_WEBHOOK)).toBe(VALID_WEBHOOK);
  });

  it('rejects non-HTTPS URLs', () => {
    expect(() => validateGoogleChatWebhookUrl('http://chat.googleapis.com/v1/spaces/x/messages?key=a&token=b'))
      .toThrow('https://');
  });

  it('rejects non-Google Chat hosts', () => {
    expect(() => validateGoogleChatWebhookUrl('https://example.com/v1/spaces/x/messages?key=a&token=b'))
      .toThrow('Google Chat');
  });

  it('rejects URLs missing key or token', () => {
    expect(() => validateGoogleChatWebhookUrl('https://chat.googleapis.com/v1/spaces/x/messages?key=a'))
      .toThrow('missing key or token');
  });

  it('rejects a Chat space ID without the full webhook URL', () => {
    expect(() => validateGoogleChatWebhookUrl('spaces/AAAAIGq4m5c'))
      .toThrow('space ID');
  });
});

describe('extractGoogleChatSpaceHint', () => {
  it('returns a space hint without secrets', () => {
    expect(extractGoogleChatSpaceHint(VALID_WEBHOOK)).toBe('spaces/AAAAIGq4m5c');
  });
});
