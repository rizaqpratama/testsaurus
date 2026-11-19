import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class ListWorkflowsDto {
  @IsString()
  @IsNotEmpty()
  repoName: string;

  @IsString()
  @IsOptional()
  ref?: string;
}
