import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { AutomationRepairPhase, AutomationRepairJobStatus } from '../automation-repair-job.entity';

export class ClaimAutomationRepairJobDto {
  @IsString()
  @MaxLength(255)
  workerId: string;

  // Compatibility for workers deployed before multi-repository support.
  @IsOptional() @IsString() @MaxLength(150)
  allowedRepository?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(100)
  @IsString({ each: true }) @MaxLength(150, { each: true })
  allowedRepositories?: string[];

}

export class HeartbeatAutomationRepairJobDto {
  @IsString()
  @MaxLength(64)
  leaseToken: string;

  @IsIn(['preparing', 'investigating', 'proposing_patch'])
  phase: Exclude<AutomationRepairPhase, 'queued' | 'finished'>;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-f\d]{40,64}$/i)
  resolvedCommit?: string;
}

export class CompleteAutomationRepairJobDto {
  @IsString()
  @MaxLength(64)
  leaseToken: string;

  @IsIn(['patch_ready', 'needs_human', 'failed'])
  status: Extract<AutomationRepairJobStatus, 'patch_ready' | 'needs_human' | 'failed'>;

  @IsString()
  @MaxLength(30000)
  diagnosis: string;

  @IsOptional()
  @IsString()
  @MaxLength(300000)
  patchDiff?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50000)
  report?: string;
}
