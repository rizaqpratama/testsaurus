import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import { createHash } from 'node:crypto';
import { redactRepairText, type AutomationRepairEvidenceBundle } from '@testsaurus/shared';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { StorageService } from '../storage/storage.service';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { EVIDENCE_IMAGE_TYPES as IMAGE_TYPES, EVIDENCE_TEXT_TYPES as TEXT_TYPES, REPAIR_EVIDENCE_LIMITS, selectRepairEvidenceAttachments, repairTextBudgets } from './automation-repair-evidence-selection';

const MAX_ATTACHMENT_BYTES = REPAIR_EVIDENCE_LIMITS.attachmentBytes;
const MAX_TOTAL_BYTES = REPAIR_EVIDENCE_LIMITS.totalBytes;

@Injectable()
export class AutomationRepairEvidenceService {
  constructor(
    @InjectRepository(TestRunItem) private readonly items: Repository<TestRunItem>,
    @InjectRepository(TestRunArtifact) private readonly artifacts: Repository<TestRunArtifact>,
    private readonly storage: StorageService,
    @InjectRepository(TestRunExecution) private readonly executions: Repository<TestRunExecution>,
  ) {}

  async collect(job: AutomationRepairJob): Promise<AutomationRepairEvidenceBundle> {
    const bundle: AutomationRepairEvidenceBundle = { executionContext: null, history: [], attachments: [], limitations: [] };
    const execution = await this.executions.findOneBy({ id: job.executionId, testRunId: job.testRunId });
    if (execution) bundle.executionContext = { executionId: execution.id, commit: execution.commit,
      repository: execution.githubRepoOwner && execution.githubRepoName ? `${execution.githubRepoOwner}/${execution.githubRepoName}` : null,
      configurationVersion: execution.configurationVersion,
      planDigest: execution.jobPlanYaml ? createHash('sha256').update(execution.jobPlanYaml).digest('hex') : null };
    else bundle.limitations.push('The failed execution context is unavailable; historical context equivalence cannot be established.');
    const refs = job.failures.map((failure) => failure.refId);
    const history = await this.items.find({ where: { testRunId: job.testRunId, tcRefId: In(refs), testRunExecutionId: Not(job.executionId), executionStatus: In(['passed', 'failed', 'error']),
      execution: { githubRepoOwner: job.repositoryOwner, githubRepoName: job.repositoryName } },
      relations: ['execution'], order: { createdAt: 'DESC', id: 'DESC' }, take: 30 });
    if (history.length === 30) bundle.limitations.push('History was limited to the 30 most recent matching scenario results.');
    bundle.history = history.map((item) => ({
      executionId: item.testRunExecutionId, refId: item.tcRefId!, status: item.executionStatus,
      commit: item.execution?.commit ?? null,
      repository: item.execution?.githubRepoOwner && item.execution.githubRepoName ? `${item.execution.githubRepoOwner}/${item.execution.githubRepoName}` : null,
      configurationVersion: item.execution?.configurationVersion ?? null,
      planDigest: item.execution?.jobPlanYaml ? createHash('sha256').update(item.execution.jobPlanYaml).digest('hex') : null,
      errorLog: item.errorLog ? redactRepairText(item.errorLog, 2000) : null,
      errorStack: item.errorStack ? redactRepairText(item.errorStack, 2000) : null,
      recordedAt: item.createdAt.toISOString(),
    }));
    bundle.limitations.push('History includes only this repository’s recorded results; runs without repository provenance are excluded.');
    bundle.limitations.push('Historical results may use different code, data, or environment state. No scenario rerun has been performed.');
    const groups = await Promise.all(job.failures.map(async (failure) => {
      const records = await this.artifacts.find({ where: { testRunItemId: failure.itemId, testRunItem: { testRunId: job.testRunId, testRunExecutionId: job.executionId } },
        order: { id: 'DESC' }, take: REPAIR_EVIDENCE_LIMITS.metadataPerCase + 1 });
      if (records.length > REPAIR_EVIDENCE_LIMITS.metadataPerCase)
        bundle.limitations.push(`Case ${failure.refId}: attachment metadata was limited to the ${REPAIR_EVIDENCE_LIMITS.metadataPerCase} most recent records.`);
      return records.slice(0, REPAIR_EVIDENCE_LIMITS.metadataPerCase);
    }));
    const records = selectRepairEvidenceAttachments(job.failures, groups);
    const budgets = repairTextBudgets(records);
    if (groups.flat().length > records.length) bundle.limitations.push('Evidence loading is limited to 20 attachments and six screenshots. Failed-step evidence and recent screenshots are prioritized across cases; unlinked screenshots are not confirmed failure-step matches.');
    for (const artifact of groups.flat().filter((record) => (!IMAGE_TYPES.has(record.mimeType) && !TEXT_TYPES.has(record.mimeType)) || record.size > MAX_ATTACHMENT_BYTES).slice(0, 20))
      bundle.limitations.push(`Attachment #${artifact.id} was not loaded: unsupported format or evidence size limit.`);
    let totalBytes = 0;
    let images = 0;
    let textCharacters = 0;
    for (const artifact of records) {
      const image = IMAGE_TYPES.has(artifact.mimeType);
      if ((!image && !TEXT_TYPES.has(artifact.mimeType)) || artifact.size > MAX_ATTACHMENT_BYTES || totalBytes + artifact.size > MAX_TOTAL_BYTES || (image && images >= 6)) {
        bundle.limitations.push(`Attachment #${artifact.id} was not loaded: unsupported format or evidence size limit.`);
        continue;
      }
      try {
        const object = await this.storage.getObjectStream(artifact.storedName);
        const chunks: Buffer[] = [];
        let size = 0;
        try {
          for await (const chunk of object.body) {
            const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += bytes.length;
            if (size > MAX_ATTACHMENT_BYTES || totalBytes + size > MAX_TOTAL_BYTES) throw new Error('Evidence size limit');
            chunks.push(bytes);
          }
        } finally { object.body.destroy(); }
        const content = Buffer.concat(chunks);
        if (image && !validImage(content, artifact.mimeType)) throw new Error('Unsupported image bytes');
        totalBytes += size;
        if (image) images += 1;
        const redactedText = image ? '' : redactRepairText(content.toString('utf8'), MAX_ATTACHMENT_BYTES);
        const text = redactedText.slice(0, budgets.get(artifact.id) ?? 0);
        if (!image) {
          textCharacters += text.length;
          if (text.length < redactedText.length) bundle.limitations.push(`Attachment #${artifact.id} text was truncated to the evidence budget.`);
        }
        bundle.attachments.push({ id: artifact.id, itemId: artifact.testRunItemId, name: redactRepairText(artifact.originalName, 255), mimeType: artifact.mimeType,
          ...(!image && job.buildState?.optimizationVersion === 1 ? { fullContent: redactedText } : {}),
          content: image ? content.toString('base64') : text, encoding: image ? 'base64' : 'utf8' });
      } catch {
        bundle.limitations.push(`Attachment #${artifact.id} could not be read. Its contents were not used for classification.`);
        // A storage outage should not make every remaining attachment retry it.
        break;
      }
    }
    return bundle;
  }
}

function validImage(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}
