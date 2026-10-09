'use client';
import type { DashboardWidget, ErrorRateHistory } from '@testsaurus/shared';
import ErrorRateWidget from './ErrorRateWidget';
import { chartLabelMode } from '../views/chart-labels';

export default function ErrorRateView({
  projectId,
  widget,
  history,
}: {
  projectId: number;
  widget: DashboardWidget;
  history: ErrorRateHistory;
}) {
  return (
    <ErrorRateWidget
      projectId={projectId}
      history={history}
      view={widget.viewKey}
      labelMode={chartLabelMode(widget)}
    />
  );
}
