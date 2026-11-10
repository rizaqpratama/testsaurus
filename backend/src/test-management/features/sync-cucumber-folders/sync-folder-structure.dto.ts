import { IsNumber, IsOptional, IsString } from 'class-validator';

export class SyncFolderStructureDto {
  @IsString()
  cucumberProjectId: string;

  @IsNumber()
  testSuiteId: number;

  @IsOptional()
  @IsString()
  sourceFolderId?: string;

  @IsOptional()
  @IsNumber()
  destinationParentFolderId?: number | null;

  @IsOptional()
  @IsString()
  destinationNewFolderName?: string | null;
}
