import { IsIn } from 'class-validator';

export class SyncTestRunSnapshotsDto {
  @IsIn(['all', 'not_executed_only'])
  mode: 'all' | 'not_executed_only';
}
