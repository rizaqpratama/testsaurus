// TEMPORARY — remove when Cucumber Studio migration is complete.

import { IsString, IsNotEmpty, IsArray, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import type { CucumberScenario } from '@testsaurus/shared';

export class CucumberImportBodyDto {
  @IsString()
  @IsNotEmpty()
  cucumberProjectId: string;

  /** Full scenario objects from the frontend — avoids a full re-fetch on import. */
  @IsArray()
  scenarios: CucumberScenario[];

  @IsInt()
  @Type(() => Number)
  targetFolderId: number;
}
