// TEMPORARY — remove when Cucumber Studio migration is complete.

import { IsString, IsNotEmpty, IsArray, IsInt, IsOptional, IsIn, IsObject } from 'class-validator';
import { Type } from 'class-transformer';
import type { CucumberScenario, CucumberImportMode } from '@testsaurus/shared';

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
