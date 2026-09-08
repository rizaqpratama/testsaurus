import { ArrayMaxSize, ArrayUnique, IsArray, IsInt } from 'class-validator';

export class ReplaceDashboardAutomationTestRunsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  testRunIds: number[];
}
