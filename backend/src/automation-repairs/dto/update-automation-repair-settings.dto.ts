import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { AutomationRepairSourceMode } from '@testsaurus/shared';

export class UpdateAutomationRepairSettingsDto {
  @IsBoolean() enabled: boolean;
  @IsString() @MinLength(1) @MaxLength(255)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/)
  baseBranch: string;
  @IsIn(['latest_branch', 'execution_commit']) sourceMode: AutomationRepairSourceMode;
  @IsBoolean() autoPublishDraft: boolean;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(1000) publisherToken?: string;
  @IsOptional() @IsBoolean() clearPublisherToken?: boolean;
}
