import {
  IsString,
  IsArray,
  IsBoolean,
  ValidateNested,
  IsUUID,
  IsIn,
  Validate,
} from 'class-validator';
import { Type } from 'class-transformer';
import { WidgetType, MetricKey } from '@testsaurus/shared';

const WIDGET_TYPES: WidgetType[] = ['metric_card', 'donut_chart', 'bar_chart', 'table'];
const METRIC_KEYS: MetricKey[] = [
  'test_case_count',
  'automation_status_distribution',
  'unmaintained_test_case_count',
  'coverage_gap_count',
  'test_cases_by_module',
  'upcoming_sprint_impact',
  'top_failed_search_queries',
];

export class WidgetConfigDto {
  @IsIn(METRIC_KEYS)
  metric: MetricKey;

  @ValidateNested()
  @Type(() => WidgetFiltersDto)
  filters?: WidgetFiltersDto;
}

class WidgetFiltersDto {
  @IsString()
  @IsUUID()
  projectId?: string;

  @IsString()
  @IsUUID()
  moduleId?: string;

  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsString()
  @IsUUID()
  ownerId?: string;

  @IsString()
  @IsUUID()
  teamId?: string;

  @ValidateNested()
  @Type(() => DateRangeDto)
  dateRange?: DateRangeDto;
}

class DateRangeDto {
  @IsString()
  from?: string;

  @IsString()
  to?: string;
}

class LayoutItemDto {
  @IsString()
  i: string;

  @IsIn([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  x: number;

  @IsIn([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  y: number;

  @IsIn([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  w: number;

  @IsIn([1, 2, 3, 4, 5, 6])
  h: number;
}

class WidgetDto {
  @IsUUID()
  id: string;

  @IsString()
  title: string;

  @IsIn(WIDGET_TYPES)
  widgetType: WidgetType;

  @ValidateNested()
  @Type(() => WidgetConfigDto)
  config: WidgetConfigDto;

  @ValidateNested()
  @Type(() => LayoutItemDto)
  layout: LayoutItemDto;

  @IsBoolean()
  enabled: boolean;
}

export class PutDashboardDto {
  @IsUUID()
  dashboardId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WidgetDto)
  widgets: WidgetDto[];
}