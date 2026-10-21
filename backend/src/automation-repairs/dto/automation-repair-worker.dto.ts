import { REPAIR_BASELINE_STATES, REPAIR_TRIAGE_CAUSES, REPAIR_TRIAGE_REPEATABILITY, REPAIR_TRIAGE_ACTIONS, REPAIR_TRIAGE_CONFIDENCE, type AutomationRepairTriage, type AutomationRepairTokenUsage, type AutomationRepairUsageAccounting } from '@testsaurus/shared';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, Min, Max, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, IsISO8601, Matches, MaxLength, ValidateNested } from 'class-validator';
import type { AutomationRepairPhase, AutomationRepairJobStatus } from '../automation-repair-job.entity';

const USAGE_ACCOUNTING_SOURCES = ['cursor_terminal', 'codex_session', 'opencode_provider'] as const;
const USAGE_ACCOUNTING_COVERAGES = ['partial', 'unknown'] as const;

export class AutomationRepairUsageAccountingDto {
  @IsOptional() @IsIn(USAGE_ACCOUNTING_SOURCES) source?: AutomationRepairUsageAccounting['source'];
  @IsOptional() @IsIn(USAGE_ACCOUNTING_COVERAGES) coverage?: AutomationRepairUsageAccounting['coverage'];
}

export class AutomationRepairTokenUsageDto {
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) inputTokens: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) cachedInputTokens: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) outputTokens: number;
  @IsOptional() @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) reasoningTokens?: number;
  @IsOptional() @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) textOutputTokens?: number;
  @IsOptional() @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) requestCount?: number;
  @IsOptional() @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) cacheWriteTokens?: number;
  @IsOptional() @IsString() @MaxLength(100) model?: string;
  @IsOptional() @IsBoolean() modelUncertain?: boolean;
  @IsOptional() @IsIn(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']) reasoningEffort?: AutomationRepairTokenUsage['reasoningEffort'];
  @IsOptional() @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) maxContextTokens?: number;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AutomationRepairUsageAccountingDto) accounting?: AutomationRepairUsageAccountingDto;
}

export class AutomationRepairUsageDto {
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AutomationRepairTokenUsageDto) triage?: AutomationRepairTokenUsageDto | null;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AutomationRepairTokenUsageDto) repair?: AutomationRepairTokenUsageDto | null;
}

export class AutomationRepairRuntimeMetadataDto {
  @IsOptional() @IsIn([1]) repairOptimizationVersion?: 1;
  @IsOptional() @IsIn(['low','high','max']) requestedReasoningEffort?: 'low' | 'high' | 'max';
  @IsOptional() @IsInt() @Min(4) @Max(100) triageMaxSteps?: number;
  @IsOptional() @IsInt() @Min(4) @Max(100) patchMaxSteps?: number;
  @IsOptional() @IsIn(['opencode']) harness?: 'opencode';
  @IsOptional() @IsString() @MaxLength(100) opencodeVersion?: string;
  @IsOptional() @IsString() @MaxLength(100) cursorProviderVersion?: string;
  @IsOptional() @IsIn(['cursor','opencode','deepseek']) primaryProvider?: 'cursor' | 'opencode' | 'deepseek';
  @IsOptional() @IsString() @MaxLength(100) fallbackModel?: string;
  @IsOptional() @IsIn(['deepseek-flash','deepseek-v4.1-flash-free']) secondaryModel?: string;
  @IsOptional() @IsIn(['deepseek-flash']) imagePrimaryModel?: string;
  @IsOptional() @IsBoolean() primaryAvailable?: boolean;
  @IsOptional() @IsBoolean() primarySupportsImages?: boolean;
  @IsOptional() @IsString() @MaxLength(64) policyFingerprint?: string;
  @IsOptional() @IsIn(['cursor', 'codex']) agentProvider?: 'cursor' | 'codex';
  @IsOptional() @IsString() @MaxLength(100) cursorVersion?: string;
  @IsOptional() @IsString() @MaxLength(100) requestedModel?: string;
  @IsOptional() @IsString() @MaxLength(100) resolvedModel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  codexVersion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  nodeVersion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  gitVersion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  runtimeImage?: string;
}

export class AutomationRepairExecutionDiagnosticsDto {
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) requestCount: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) toolCount: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) promptCharacters: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) providerWaitMs: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) durationMs: number;
}
export class AutomationRepairProviderExecutionDto {
  @IsUUID() id: string;
  @IsIn(['triage','repair']) phase: 'triage' | 'repair';
  @IsInt() @Min(0) batch: number;
  @IsInt() @Min(1) @Max(5) sequence: number;
  @IsIn(['cursor','google','deepseek','opencode']) provider: 'cursor' | 'google' | 'deepseek' | 'opencode';
  @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/) requestedModel: string;
  @IsOptional() @IsString() @MaxLength(100) resolvedModel?: string;
  @IsIn(['started','completed','failed']) status: 'started' | 'completed' | 'failed';
  @IsISO8601() startedAt: string;
  @IsOptional() @IsISO8601() finishedAt?: string;
  @IsOptional() @IsString() @MaxLength(200) sessionId?: string;
  @IsOptional() @IsIn(['quota','rate_limit','transient','auth','model','protocol','cancelled','unknown']) failureKind?: 'quota' | 'rate_limit' | 'transient' | 'auth' | 'model' | 'protocol' | 'cancelled' | 'unknown';
  @IsOptional() @IsObject() @ValidateNested() @Type(()=>AutomationRepairTokenUsageDto) usage?: AutomationRepairTokenUsageDto | null;
  @IsOptional() @IsObject() @ValidateNested() @Type(()=>AutomationRepairExecutionDiagnosticsDto) diagnostics?: AutomationRepairExecutionDiagnosticsDto;
}
export class RecordAutomationRepairExecutionDto {
  @IsString() @MaxLength(64) leaseToken: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(()=>AutomationRepairProviderExecutionDto) execution?: AutomationRepairProviderExecutionDto;
  @IsOptional() @IsIn(['deepseek','google','opencode']) fallbackProvider?: 'deepseek' | 'google' | 'opencode';
  @IsOptional() @IsIn(['triage','repair']) selectFallbackFor?: 'triage' | 'repair';
  @IsOptional() @IsInt() @Min(0) batchIndex?: number;
}

export class ClaimAutomationRepairJobDto {
  @IsOptional() @IsInt() @Min(1) @Max(2) protocolVersion?: number;
  @IsString()
  @MaxLength(255)
  workerId: string;

  // Compatibility for workers deployed before multi-repository support.
  @IsOptional() @IsString() @MaxLength(150)
  allowedRepository?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(100)
  @IsString({ each: true }) @MaxLength(150, { each: true })
  allowedRepositories?: string[];

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AutomationRepairRuntimeMetadataDto)
  runtimeMetadata?: AutomationRepairRuntimeMetadataDto;
}

export class HeartbeatAutomationRepairJobDto {
  @IsString()
  @MaxLength(64)
  leaseToken: string;

  @IsIn(['preparing', 'triaging', 'investigating', 'proposing_patch'])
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
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(240) changeSummary?: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AutomationRepairUsageDto) usage?: AutomationRepairUsageDto;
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

  @IsOptional()
  @IsString()
  @MaxLength(200)
  sessionId?: string;

  @IsOptional()
  @IsIn(['automation_defect', 'suspected_application_bug', 'environment_or_data', 'not_reproduced', 'unknown'])
  proposedClassification?: 'automation_defect' | 'suspected_application_bug' | 'environment_or_data' | 'not_reproduced' | 'unknown';
}

export class AutomationRepairSourceReferenceDto {
  @IsString() @MaxLength(250) path: string;
  @IsInt() @Min(1) @Max(1000000) line: number;
}

export class AutomationRepairTriageDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100) headline?: string;
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(240) summary?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => AutomationRepairSourceReferenceDto) sourceReferences?: AutomationRepairSourceReferenceDto[];
  @IsOptional() @IsIn(REPAIR_BASELINE_STATES) baselineState?: AutomationRepairTriage['baselineState'];
  @IsIn(REPAIR_TRIAGE_CAUSES) cause: AutomationRepairTriage['cause'];
  @IsIn(REPAIR_TRIAGE_REPEATABILITY) repeatability: AutomationRepairTriage['repeatability'];
  @IsIn(REPAIR_TRIAGE_ACTIONS) action: AutomationRepairTriage['action'];
  @IsIn(REPAIR_TRIAGE_CONFIDENCE) confidence: AutomationRepairTriage['confidence'];
  @IsString() @IsNotEmpty() @MaxLength(12000) reasoning: string;
  @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(2000, { each: true }) evidence: string[];
  @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(2000, { each: true }) limitations: string[];
}

export class SubmitAutomationRepairTriageDto {
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AutomationRepairUsageDto) usage?: AutomationRepairUsageDto;
  @IsString() @MaxLength(64) leaseToken: string;
  @IsObject() @ValidateNested() @Type(() => AutomationRepairTriageDto) triage: AutomationRepairTriageDto;
  @IsOptional() @IsString() @MaxLength(200) sessionId?: string;
}

export class AutomationRepairEvidenceDto {
  @IsString() @MaxLength(64) leaseToken: string;
}
