'use client';
import type { DashboardWidget, ErrorRateHistory } from '@testsaurus/shared';
import ErrorRateWidget from './ErrorRateWidget';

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
    />
  );
}
