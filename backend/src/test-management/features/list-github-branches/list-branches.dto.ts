import { IsNotEmpty, IsString } from 'class-validator';

export class ListBranchesDto {
  @IsString()
  @IsNotEmpty()
  repoName: string;
}
