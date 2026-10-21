import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AutomationRepairProviderExecution } from '@testsaurus/shared';
import { hasInvalidRepairUsage } from './automation-repair-build';

const immutable = ['id','phase','batch','sequence','provider','requestedModel','startedAt'] as const;
const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))) : item);

export function upsertProviderExecution(records: AutomationRepairProviderExecution[], value: AutomationRepairProviderExecution, batchCount: number) {
  if (value.batch >= batchCount || value.batch < 0 || value.sequence > 5 || value.sequence < 1)
    throw new BadRequestException('Unknown provider execution batch or sequence');
  if (hasInvalidRepairUsage({ triage: value.usage })) throw new BadRequestException('Invalid provider execution usage');
  if (value.status === 'started' ? Boolean(value.finishedAt) || value.usage != null : !value.finishedAt || Date.parse(value.finishedAt) < Date.parse(value.startedAt))
    throw new BadRequestException('Invalid provider execution lifecycle');
  const index = records.findIndex(record=>record.id===value.id);
  if (index < 0) {
    if (value.status !== 'started') throw new ConflictException('Provider execution was not started');
    if (records.length >= Math.min(10_000,batchCount*10)) throw new BadRequestException('Provider execution limit reached');
    if (records.some(record=>record.phase===value.phase && record.batch===value.batch && record.sequence===value.sequence))
      throw new ConflictException('Provider execution sequence already exists');
    return [...records,value];
  }
  const prior=records[index];
  if (immutable.some(key=>prior[key]!==value[key])) throw new ConflictException('Provider execution identity changed');
  // A repeated start after a lost response is harmless, including after completion.
  if (value.status==='started') return records;
  if (prior.status!=='started') {
    if (canonical(prior)!==canonical(value)) throw new ConflictException('Provider execution already finished differently');
    return records;
  }
  return records.map((record,position)=>position===index?value:record);
}

export function assertCheckpointExecution(records: AutomationRepairProviderExecution[], id: string, stage: 'triage' | 'repair', batch: number, preparesPatch: boolean) {
  const execution=records.find(record=>record.id===id);
  if (!execution || execution.phase!==stage || execution.batch!==batch || ['started','interrupted'].includes(execution.status))
    throw new ConflictException('Checkpoint does not reference a finished execution for this batch');
  if ((stage==='triage' || preparesPatch) && execution.status!=='completed') throw new ConflictException('Checkpoint requires a successful provider execution');
}
