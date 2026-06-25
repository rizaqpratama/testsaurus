import { IsNotEmpty, IsString } from 'class-validator';

export class ListWorkflowsDto {
  @IsString()
  @IsNotEmpty()
  repoName: string;
}
