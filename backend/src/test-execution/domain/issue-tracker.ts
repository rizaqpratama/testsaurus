import type { TestRunItem } from './test-run-item.entity';

export interface IssueTrackerCredentials {
  token: string;
  userEmail?: string;
}

/** A piece of evidence attached to the posted comment, linked to a step or to the whole run item. */
export interface IssueTrackerAttachment {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  stepIndex: number | null;
  thumbnailUrl?: string | null;
}

/** An attachment as stored by the tracker after upload. */
export interface UploadedIssueTrackerAttachment {
  id: string;
  filename: string;
  url: string;
  thumbnailUrl: string | null;
}

/** Where Execution sends results and evidence for a ticket. Jira is the only implementation today. */
export interface IssueTracker {
  uploadAttachment(
    ticketId: string,
    filename: string,
    content: Buffer,
    contentType: string,
    credentials: IssueTrackerCredentials,
  ): Promise<UploadedIssueTrackerAttachment>;
  /** Renders a comment for the item in the tracker's native format. */
  renderComment(item: TestRunItem, attachments: IssueTrackerAttachment[], override?: string): string | object;
  postComment(ticketId: string, body: string | object, credentials: IssueTrackerCredentials): Promise<{ commentId: string }>;
}

export const ISSUE_TRACKER = Symbol('ISSUE_TRACKER');
