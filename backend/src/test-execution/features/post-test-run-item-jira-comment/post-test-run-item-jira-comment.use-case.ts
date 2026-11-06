import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityFacade } from '../../../identity/public/identity.facade';
import { ISSUE_TRACKER, type IssueTracker, type IssueTrackerAttachment } from '../../domain/issue-tracker';
import { StorageService } from '../../../storage/storage.service';
import { PostJiraCommentDto } from '../../../test-runs/dto/post-jira-comment.dto';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { TestRunReader } from '../../domain/test-run-reader';

@Injectable()
export class PostTestRunItemJiraCommentUseCase {
  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    private readonly storage: StorageService,
    private readonly reader: TestRunReader,
    @Inject(ISSUE_TRACKER) private readonly issueTracker: IssueTracker,
    @Optional() private readonly usersService?: IdentityFacade,
  ) {}

  async execute(input: { itemId: number; dto: PostJiraCommentDto; actorId: number }): Promise<TestRunItem> {
    const { itemId, dto, actorId } = input;
    const jiraCreds = await this.usersService?.resolveJiraCredentials(actorId);
    if (!jiraCreds?.token) {
      throw new BadRequestException('JIRA Personal Access Token not configured. Set it in Settings → Integrations.');
    }

    const item = await this.reader.withLiveCatalogItems(() => this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'artifacts'],
    }), 0);
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    const creds = { token: jiraCreds.token, userEmail: jiraCreds.userEmail };

    // Upload artifacts to Jira and collect links
    const jiraAttachments: IssueTrackerAttachment[] = [];
    for (const artifact of item.artifacts ?? []) {
      try {
        const { buffer, contentType } = await this.storage.getObjectBuffer(artifact.storedName);
        const uploaded = await this.issueTracker.uploadAttachment(dto.ticketId, artifact.originalName, buffer, contentType, creds);
        jiraAttachments.push({
          id: uploaded.id,
          filename: uploaded.filename,
          url: uploaded.url,
          mimeType: artifact.mimeType || contentType,
          stepIndex: artifact.stepIndex,
          thumbnailUrl: uploaded.thumbnailUrl ?? null,
        });
      } catch (err: any) {
        // Log but don't block comment posting if an attachment upload fails
        console.warn(`Failed to upload artifact "${artifact.originalName}" to Jira: ${err.message}`);
      }
    }

    const commentBody = this.issueTracker.renderComment(item, jiraAttachments, dto.commentBody);

    const { commentId } = await this.issueTracker.postComment(dto.ticketId, commentBody, creds);

    item.jiraTicketId = dto.ticketId;
    item.jiraCommentId = commentId;
    item.jiraPostedAt = new Date();

    return this.itemRepo.save(item);
  }
}
