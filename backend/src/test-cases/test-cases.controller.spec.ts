import { FindTestCaseTitleConflictsController } from '../test-management/features/find-test-case-title-conflicts/find-test-case-title-conflicts.controller';
import { TestCasesController } from './test-cases.controller';
import type { TestCasesService } from './test-cases.service';

/**
 * `search-semantic` takes a raw body with no DTO, so nothing coerces its shape
 * the way TestCaseQueryDto does for the GET routes. Now that the filters are
 * multi-valued, a single value reaching `= ANY($n::text[])` is a 500
 * ("malformed array literal") — and mcp-server still sends `status: 'active'`.
 */
describe('TestCasesController.searchSemantic', () => {
  let controller: TestCasesController;
  const service = { searchSemantic: vi.fn().mockResolvedValue([]) };

  const filtersOf = () => service.searchSemantic.mock.calls[0][3];

  // Constructed directly rather than through a testing module: the controller's
  // guards pull in the whole DI graph, and none of it is relevant to body shape.
  beforeEach(() => {
    vi.clearAllMocks();
    controller = new TestCasesController(service as unknown as TestCasesService);
  });

  it('wraps single-valued filters so existing callers keep working', async () => {
    await controller.searchSemantic(1, {
      q: 'login',
      status: 'active',
      priority: 'high',
      automationTestCoverage: 'auto',
    });

    expect(filtersOf()).toMatchObject({
      status: ['active'],
      priority: ['high'],
      automationTestCoverage: ['auto'],
    });
  });

  it('passes multi-valued filters through untouched', async () => {
    await controller.searchSemantic(1, {
      q: 'login',
      status: ['active', 'draft'],
      priority: ['critical', 'high'],
    });

    expect(filtersOf()).toMatchObject({
      status: ['active', 'draft'],
      priority: ['critical', 'high'],
    });
  });

  it('leaves absent filters undefined rather than sending an empty array', async () => {
    await controller.searchSemantic(1, { q: 'login' });

    // An empty array would reach the query and match nothing.
    expect(filtersOf()).toMatchObject({
      status: undefined,
      priority: undefined,
      automationTestCoverage: undefined,
    });
  });

  it('accepts the legacy `q` alias for `query`', async () => {
    await controller.searchSemantic(1, { q: 'login' });

    expect(service.searchSemantic).toHaveBeenCalledWith(1, 'login', 20, expect.anything());
  });
});

describe('TestCasesController.findTitleConflicts', () => {
  let controller: FindTestCaseTitleConflictsController;
  const operation = { execute: vi.fn().mockResolvedValue([]) };

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new FindTestCaseTitleConflictsController(operation as any);
  });

  it('passes the project, title and exclusion through', async () => {
    await controller.findTitleConflicts(3, { title: 'Login works', excludeId: 7 });

    expect(operation.execute).toHaveBeenCalledWith({ projectId: 3, title: 'Login works', excludeId: 7 });
  });

  it('leaves excludeId undefined when creating', async () => {
    await controller.findTitleConflicts(3, { title: 'Login works' });

    expect(operation.execute).toHaveBeenCalledWith({ projectId: 3, title: 'Login works', excludeId: undefined });
  });
});

describe('TestCasesController.duplicate', () => {
  let controller: TestCasesController;
  const service = { duplicate: vi.fn().mockResolvedValue({ id: 99 }) };

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new TestCasesController(service as unknown as TestCasesService);
  });

  it('passes the id, body and actor through', async () => {
    await controller.duplicate(7, { title: 'Login flow (1)' }, { user: { id: 5, auth0Sub: 'auth0|1' } as any });

    expect(service.duplicate).toHaveBeenCalledWith(7, { title: 'Login flow (1)' }, { id: 5, sub: 'auth0|1' });
  });

  it('falls back to a null actor when unauthenticated', async () => {
    await controller.duplicate(7, { title: 'Copy' }, {});

    expect(service.duplicate).toHaveBeenCalledWith(7, { title: 'Copy' }, { id: null, sub: null });
  });
});
