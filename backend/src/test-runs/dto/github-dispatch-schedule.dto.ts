import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import type {
  GithubDispatchScheduleFrequency,
  GithubDispatchScheduleRecurrence,
  GithubDispatchScheduleWeekday,
  UpdateGithubDispatchSchedulePayload,
  UpsertGithubDispatchSchedulePayload,
} from '@testsaurus/shared';

class GithubDispatchScheduleRecurrenceDto implements GithubDispatchScheduleRecurrence {
  @IsIn(['daily', 'weekly', 'specific_days'])
  frequency!: GithubDispatchScheduleFrequency;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  weekday?: GithubDispatchScheduleWeekday;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  weekdays?: GithubDispatchScheduleWeekday[];

  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  time!: string;

  @IsString()
  timezone!: string;
}

export class UpsertGithubDispatchScheduleDto implements UpsertGithubDispatchSchedulePayload {
  @ValidateNested()
  @Type(() => GithubDispatchScheduleRecurrenceDto)
  recurrence!: GithubDispatchScheduleRecurrenceDto;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class UpdateGithubDispatchScheduleDto implements UpdateGithubDispatchSchedulePayload {
  @IsOptional()
  @ValidateNested()
  @Type(() => GithubDispatchScheduleRecurrenceDto)
  recurrence?: GithubDispatchScheduleRecurrenceDto;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}
