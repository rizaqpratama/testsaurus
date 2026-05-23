import {
  IsString,
  IsArray,
  ValidateNested,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';
import { WidgetType, MetricKey } from '@testsaurus/shared';
import { WidgetConfigDto } from './put-dashboard.dto';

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

class WidgetDataRequestDto {
  @IsString()
  id: string;

  @IsIn(WIDGET_TYPES)
  widgetType: WidgetType;

  @ValidateNested()
  @Type(() => WidgetConfigDto)
  config: WidgetConfigDto;
}

export class GetWidgetDataDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WidgetDataRequestDto)
  widgets: WidgetDataRequestDto[];
}