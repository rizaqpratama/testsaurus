import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { REQUIRED_SCOPE_KEY } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { TestRunArchivalController } from './test-run-archival.controller';

describe('TestRunArchivalController', () => {
  const controller = new TestRunArchivalController({} as never);

  it('requires MANAGE_TEST_RUN_ARCHIVAL for project-scoped policy mutations', () => {
    const createMeta = Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.create);
    const updateMeta = Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.update);
    const removeMeta = Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.remove);
    const triggerMeta = Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.trigger);

    expect(createMeta.scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
    expect(updateMeta.scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
    expect(removeMeta.scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
    expect(triggerMeta.scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
  });

  it('requires MANAGE_TEST_RUN_ARCHIVAL for execution history lookup', () => {
    const meta = Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.executions);

    expect(meta.scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
  });
});
