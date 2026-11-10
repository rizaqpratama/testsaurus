import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { REQUIRED_SCOPE_KEY } from '../src/identity/public/require-scope.decorator';
import { Scope } from '../src/identity/public/scopes';
import { ListReviewAnomalyCaseRunsController } from '../src/test-execution/features/list-review-anomaly-case-runs/list-review-anomaly-case-runs.controller';
import { ListReviewAnomalyCasesController } from '../src/test-execution/features/list-review-anomaly-cases/list-review-anomaly-cases.controller';
import { ListTestRunInvalidGherkinCasesController } from '../src/test-execution/features/list-test-run-invalid-gherkin-cases/list-test-run-invalid-gherkin-cases.controller';
import { ListTestRunReviewCasesController } from '../src/test-execution/features/list-test-run-review-cases/list-test-run-review-cases.controller';
import { PromoteStaleReviewCasesController } from '../src/test-execution/features/promote-stale-review-cases/promote-stale-review-cases.controller';
import { PromoteTestRunReviewCasesController } from '../src/test-execution/features/promote-test-run-review-cases/promote-test-run-review-cases.controller';

// @nestjs/swagger metadata keys (its constants module is not exported).
const API_OPERATION = 'swagger/apiOperation';
const API_USE_TAGS = 'swagger/apiUseTags';

const READ = [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS];
const routes = [
  { controller: ListTestRunReviewCasesController, handler: 'runReview', method: RequestMethod.GET, path: 'test-runs/:runId/review', scopes: READ },
  { controller: ListTestRunInvalidGherkinCasesController, handler: 'runInvalidGherkin', method: RequestMethod.GET, path: 'test-runs/:runId/review/invalid-gherkin', scopes: READ },
  { controller: PromoteTestRunReviewCasesController, handler: 'promoteRun', method: RequestMethod.POST, path: 'test-runs/:runId/review/promote', scopes: [...READ, Scope.WRITE_TEST_CASES] },
  { controller: ListReviewAnomalyCasesController, handler: 'list', method: RequestMethod.GET, path: 'review-anomaly/:queue', scopes: READ },
  { controller: ListReviewAnomalyCaseRunsController, handler: 'runs', method: RequestMethod.GET, path: 'review-anomaly/:queue/cases/:caseId/runs', scopes: READ },
  { controller: PromoteStaleReviewCasesController, handler: 'promote', method: RequestMethod.POST, path: 'review-anomaly/stale/promote', scopes: [...READ, Scope.WRITE_TEST_CASES] },
] as const;

describe('Review controllers', () => {
  it.each(routes)('$handler keeps its method, URL and both-read-scopes requirement', ({ controller, handler, method, path, scopes }) => {
    const handle = (controller.prototype as any)[handler];
    expect(Reflect.getMetadata(PATH_METADATA, controller)).toBe('projects/:projectId');
    expect(Reflect.getMetadata(METHOD_METADATA, handle)).toBe(method);
    expect(Reflect.getMetadata(PATH_METADATA, handle)).toBe(path);
    const meta = new Reflector().get(REQUIRED_SCOPE_KEY, handle);
    expect(meta).toMatchObject({ scopes, all: true, entityType: null });
    // The OpenAPI document must not change: the tag and operationId keep their pre-split values.
    expect(Reflect.getMetadata(API_USE_TAGS, controller)).toEqual(['Review']);
    expect(Reflect.getMetadata(API_OPERATION, handle).operationId).toBe(`ReviewController_${handler}`);
  });

  it('forwards run promotion with the URL project/run and authenticated audit actor', () => {
    const operation = { execute: vi.fn() };
    new PromoteTestRunReviewCasesController(operation as any).promoteRun(1, 10, { ids: [1, 2] }, { user: { id: 42, auth0Sub: 'auth0|reviewer' } } as any);
    expect(operation.execute).toHaveBeenCalledWith({ projectId: 1, runId: 10, ids: [1, 2], actor: { id: 42, sub: 'auth0|reviewer' } });
  });

  it('forwards workspace promotion without a run', () => {
    const operation = { execute: vi.fn() };
    new PromoteStaleReviewCasesController(operation as any).promote(1, { ids: [3] }, { user: { id: 42, auth0Sub: 'auth0|reviewer' } } as any);
    expect(operation.execute).toHaveBeenCalledWith({ projectId: 1, ids: [3], actor: { id: 42, sub: 'auth0|reviewer' } });
  });

  it('rejects unknown queues before calling the use case', () => {
    const query = {} as any;
    const list = { execute: vi.fn() };
    const runs = { execute: vi.fn() };
    expect(() => new ListReviewAnomalyCasesController(list as any).list(1, 'unknown', query)).toThrow('Unknown review queue');
    expect(() => new ListReviewAnomalyCaseRunsController(runs as any).runs(1, 'unknown', 5, query)).toThrow('Unknown review queue');
    expect(list.execute).not.toHaveBeenCalled();
    expect(runs.execute).not.toHaveBeenCalled();
    new ListReviewAnomalyCasesController(list as any).list(1, 'stale', query);
    new ListReviewAnomalyCaseRunsController(runs as any).runs(1, 'multiple-measured-runs', 5, query);
    expect(list.execute).toHaveBeenCalledWith({ projectId: 1, queue: 'stale', query });
    expect(runs.execute).toHaveBeenCalledWith({ projectId: 1, caseId: 5, queue: 'multiple-measured-runs', query });
  });

  it('serves a run review as the stale queue scoped to that run', () => {
    const operation = { execute: vi.fn() };
    const query = {} as any;
    new ListTestRunReviewCasesController(operation as any).runReview(1, 10, query);
    new ListTestRunInvalidGherkinCasesController(operation as any).runInvalidGherkin(1, 10, query);
    expect(operation.execute).toHaveBeenNthCalledWith(1, { projectId: 1, runId: 10, query });
    expect(operation.execute).toHaveBeenNthCalledWith(2, { projectId: 1, runId: 10, query });
  });
});
