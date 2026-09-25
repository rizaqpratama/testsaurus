export interface ProjectGoogleChatNotificationTestRun {
  id: number;
  name: string;
  branch: string | null;
  status: string;
}

export interface ProjectGoogleChatNotificationConfig {
  projectId: number;
  webhookConfigured: boolean;
  webhookSpaceHint: string | null;
  enabledTestRunIds: number[];
  enabledTestRuns: ProjectGoogleChatNotificationTestRun[];
  createdAt: string | Date | null;
  updatedAt: string | Date | null;
}

export interface UpsertProjectGoogleChatNotificationPayload {
  webhookUrl?: string;
}

export interface ReplaceProjectGoogleChatNotificationTestRunsPayload {
  testRunIds: number[];
}

const GOOGLE_CHAT_WEBHOOK_HOST = 'chat.googleapis.com';
const GOOGLE_CHAT_WEBHOOK_PATH_PREFIX = '/v1/spaces/';

export function validateGoogleChatWebhookUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Paste the full Incoming Webhook URL from Google Chat.');
  }

  if (/^spaces\/[^/\s?#]+$/i.test(trimmed)) {
    throw new Error(
      'That looks like a Chat space ID. Paste the full Incoming Webhook URL from Google Chat (starts with https://chat.googleapis.com/).',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('That does not look like a valid URL. Paste the full Incoming Webhook URL from Google Chat.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('The webhook URL must start with https://.');
  }

  if (parsed.hostname !== GOOGLE_CHAT_WEBHOOK_HOST) {
    throw new Error('Use a Google Chat Incoming Webhook URL (chat.googleapis.com), not a custom endpoint.');
  }

  if (!parsed.pathname.startsWith(GOOGLE_CHAT_WEBHOOK_PATH_PREFIX) || !parsed.pathname.endsWith('/messages')) {
    throw new Error('The URL should look like https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=...');
  }

  if (!parsed.searchParams.has('key') || !parsed.searchParams.has('token')) {
    throw new Error('The webhook URL is missing key or token. Copy the full URL from the Incoming Webhook app in Google Chat.');
  }

  return trimmed;
}

export function extractGoogleChatSpaceHint(webhookUrl: string): string | null {
  const match = /\/spaces\/([^/]+)\/messages/.exec(webhookUrl);
  if (!match?.[1]) {
    return null;
  }
  return `spaces/${match[1]}`;
}
