import { WidgetType, WidgetData } from '@testsaurus/shared';

export type MetricHandlerContext = {
  userId: string;
};

export type MetricHandlerInput = {
  widgetType: WidgetType;
  filters?: {
    projectId?: string;
    moduleId?: string;
    tags?: string[];
    ownerId?: string;
    teamId?: string;
    dateRange?: { from?: string; to?: string };
  };
};

export type MetricHandler = (
  ctx: MetricHandlerContext,
  input: MetricHandlerInput,
) => Promise<WidgetData>;