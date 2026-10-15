import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
export class RepairContextDto {
  @IsString() @MaxLength(200) label: string;
  @IsString() @MaxLength(4000) applicability: string;
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  documentIds: number[];
}
export class RepairReviewDto {
  @IsInt() @Min(0) attemptNumber: number;
  @IsString() @Matches(/^[a-f0-9]{64}$/) patchDigest: string;
  @IsOptional()
  @IsString()
  @Matches(/^[a-f0-9]{40,64}$/)
  publicationCommit?: string;
  @IsIn(['accept', 'request_changes', 'product_defect', 'need_evidence'])
  verdict: 'accept' | 'request_changes' | 'product_defect' | 'need_evidence';
  @IsString() @MaxLength(12000) explanation: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  itemIds: number[];
  @IsIn(['not_run', 'passed', 'failed']) validation:
    | 'not_run'
    | 'passed'
    | 'failed';
  @IsString() @MaxLength(4000) validationNote: string;
}
export class RepairClarificationDto {
  @IsInt() @Min(0) attemptNumber: number;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  itemIds: number[];
  @IsString() @MaxLength(12000) expectedBehavior: string;
  @IsString() @MaxLength(4000) basis: string;
  @IsBoolean() saveForReuse: boolean;
}
export class ReviseRepairDto {
  @IsInt() @Min(1) reviewId: number;
}
export class FollowUpRepairDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  itemIds: number[];
}
