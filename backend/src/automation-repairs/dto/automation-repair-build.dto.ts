import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  IsUUID,
  Matches,
} from "class-validator";
import {
  AutomationRepairTriageDto,
  AutomationRepairUsageDto,
} from "./automation-repair-worker.dto";
export class RepairBuildBatchDto {
  @IsString() @MaxLength(64) leaseToken: string;
  @IsInt() @Min(0) batchIndex: number;
}
class CaseFindingDto {
  @IsInt() @Min(1) itemId: number;
  @IsObject()
  @ValidateNested()
  @Type(() => AutomationRepairTriageDto)
  triage: AutomationRepairTriageDto;
}
class CaseOutcomeDto {
  @IsInt() @Min(1) itemId: number;
  @IsIn(["prepared", "no_change", "blocked"]) status:
    "prepared" | "no_change" | "blocked";
  @IsString() @MaxLength(240) summary: string;
}
export class RepairBuildCheckpointDto extends RepairBuildBatchDto {
  @IsOptional() @IsString() @Matches(/^[a-f0-9]{64}$/) evidenceSha256?: string;
  @IsOptional() @IsUUID() executionId?: string;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) revision: number;
  @IsIn(["triage", "repair"]) stage: "triage" | "repair";
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CaseFindingDto)
  findings?: CaseFindingDto[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CaseOutcomeDto)
  outcomes?: CaseOutcomeDto[];
  @IsOptional() @IsString() @MaxLength(280000) patchDiff?: string;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AutomationRepairUsageDto)
  usage?: AutomationRepairUsageDto;
}
