import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpsertTestSuiteWorkflowDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  workflowFile: string;

  @IsOptional()
  @IsString()
  githubRepoName?: string;

  @IsOptional()
  @IsString()
  defaultBranch?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
