import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { AutomationRepairSourceMode } from '@testsaurus/shared';

export class UpdateAutomationRepairSettingsDto {
  @IsString() @MaxLength(255)
  @Matches(/^(?:[A-Za-z0-9][A-Za-z0-9._/-]*)?$/)
  baseBranch: string;
  @IsIn(['latest_branch', 'execution_commit']) sourceMode: AutomationRepairSourceMode;
}
