// TEMPORARY — remove when Cucumber Studio migration is complete.

import type { CucumberImportMode, CucumberScenario } from '@testsaurus/shared';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

export class CucumberImportBodyDto {
  @IsString()
  @IsNotEmpty()
  cucumberProjectId: string;

  @IsIn(['selected-scenarios', 'whole-folder-tree'])
  importMode: CucumberImportMode;

  /** Full scenario objects from the frontend — avoids a full re-fetch on import. */
  @IsArray()
  scenarios: CucumberScenario[];

  @IsInt()
  @Type(() => Number)
  testSuiteId: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  destinationParentFolderId?: number | null;

  @IsOptional()
  @IsString()
  destinationNewFolderName?: string | null;

  @IsOptional()
  @IsString()
  sourceFolderId?: string;

  @IsOptional()
  @IsObject()
  scenarioFolderPaths?: Record<string, string[]>;
}
