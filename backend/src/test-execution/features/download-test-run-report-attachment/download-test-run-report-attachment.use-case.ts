import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Readable } from 'stream';
import { Repository } from 'typeorm';
import { TestRunReportAttachment } from '../../domain/test-run-report-attachment.entity';
import { isAttachmentPreviewable } from '../../domain/report-presenters';
import { TestRunReportLifecycle } from '../../domain/test-run-report-lifecycle';

@Injectable()
export class DownloadTestRunReportAttachmentUseCase {
  constructor(
    @InjectRepository(TestRunReportAttachment)
    private readonly attachmentRepo: Repository<TestRunReportAttachment>,
    private readonly lifecycle: TestRunReportLifecycle,
  ) {}

  async execute(input: { projectId: number; runId: number; attachmentId: string; mode: 'download' | 'inline' }): Promise<{ body: Readable; fileName: string; contentType: string; contentLength: number; inline: boolean }> {
    const { projectId, runId, attachmentId, mode } = input;
    const attachment = await this.attachmentRepo.findOne({
      where: { id: attachmentId },
      relations: ['generation', 'generation.testRunExecution', 'generation.testRunExecution.testRun'],
    });
    if (!attachment?.generation?.testRunExecution?.testRun) {
      throw new NotFoundException('Attachment not found');
    }
    const run = attachment.generation.testRunExecution.testRun;
    if (run.projectId !== projectId || run.id !== runId) {
      throw new NotFoundException('Attachment not found');
    }

    const storage = this.lifecycle.storageForKey(attachment.storageKey);
    const object = await storage.getObjectStream(attachment.storageKey);
    const inline = mode === 'inline' && isAttachmentPreviewable(attachment.mediaType);
    return {
      body: object.body,
      fileName: attachment.displayName,
      contentType: inline ? attachment.mediaType : 'application/octet-stream',
      contentLength: object.contentLength,
      inline,
    };
  }
}
