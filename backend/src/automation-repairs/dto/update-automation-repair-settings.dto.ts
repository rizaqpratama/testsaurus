import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { AutomationRepairSourceMode } from '@testsaurus/shared';

export class UpdateAutomationRepairSettingsDto {
  @IsOptional() @IsIn(['manual', 'daily']) queueMode?: 'manual' | 'daily';
  @IsOptional() @IsString() @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/) dailyTime?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) timeZone?: string;

  @IsString() @MaxLength(255)
  @Matches(/^(?:[A-Za-z0-9][A-Za-z0-9._/-]*)?$/)
  baseBranch: string;
  @IsIn(['latest_branch', 'execution_commit']) sourceMode: AutomationRepairSourceMode;
  @IsBoolean() autoPublishDraft: boolean;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(1000) publisherToken?: string;
  @IsOptional() @IsBoolean() clearPublisherToken?: boolean;
}
