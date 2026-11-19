import { ProjectCoverageCapture } from '../../src/test-management/domain/project-coverage-capture';
import { CaptureAllProjectCoverageUseCase } from '../../src/test-management/features/capture-all-project-coverage/capture-all-project-coverage.use-case';
import { GetProjectCoverageHistoryUseCase } from '../../src/test-management/features/get-project-coverage-history/get-project-coverage-history.use-case';

export function coverageSliceFixture(db: any, projects: any) {
  const capture = new ProjectCoverageCapture(db);
  const all = new CaptureAllProjectCoverageUseCase(projects, capture);
  return { captureProject: (projectId: number, now?: Date) => capture.capture(projectId, now), captureAll: (now?: Date) => all.execute({ now }) };
}
export function coverageHistoryFixture(repository: any) {
  const query = new GetProjectCoverageHistoryUseCase(repository);
  return { history: (projectId: number, bounds: any, definitionVersion?: number) => query.execute({ projectId, bounds, definitionVersion }) };
}
