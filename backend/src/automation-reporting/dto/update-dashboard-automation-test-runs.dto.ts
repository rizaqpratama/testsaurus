import { ArrayMaxSize, ArrayUnique, IsArray, IsInt, Min } from 'class-validator';

/** Explicit membership changes preserve unrelated concurrent selections. */
export class UpdateDashboardAutomationTestRunsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  addTestRunIds: number[];

  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  removeTestRunIds: number[];
}
