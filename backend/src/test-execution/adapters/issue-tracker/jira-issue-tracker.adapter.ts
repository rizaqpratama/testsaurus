import { Injectable } from '@nestjs/common';
import { JiraCommentClient } from './jira-comment.client';
import type { IssueTracker, IssueTrackerAttachment, IssueTrackerCredentials } from '../../domain/issue-tracker';
import type { TestRunItem } from '../../domain/test-run-item.entity';
import { JiraCommentRenderer } from './jira-comment-renderer';

/** Jira implementation of the issue tracker port: Cloud gets rich documents, Server and Data Center get wiki text. */
@Injectable()
export class JiraIssueTrackerAdapter implements IssueTracker {
  constructor(
    private readonly jira: JiraCommentClient,
    private readonly comments: JiraCommentRenderer,
  ) {}

  uploadAttachment(ticketId: string, filename: string, content: Buffer, contentType: string, credentials: IssueTrackerCredentials) {
    return this.jira.uploadAttachment(ticketId, filename, content, contentType, credentials);
  }

  renderComment(item: TestRunItem, attachments: IssueTrackerAttachment[], override?: string): string | object {
    const isCloud = (this.jira.systemBaseUrl ?? '').includes('.atlassian.net');
    return isCloud
      ? this.comments.buildAdfComment(item, attachments, override)
      : this.comments.buildTextComment(item, attachments, override);
  }

  postComment(ticketId: string, body: string | object, credentials: IssueTrackerCredentials) {
    return this.jira.postComment(ticketId, body, credentials);
  }
}
