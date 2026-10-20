import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { AutomationRepairsController, AutomationRepairsWorkerController } from './automation-repairs.controller';
import { REQUIRED_SCOPE_KEY } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';

describe('QA draft PR request', () => {
  it.each([true, false])('queues preparation=%s and only publishes an already prepared patch', async (prepare) => {
    const repairs = { requestFixForRun: vi.fn().mockResolvedValue(prepare), getForRun: vi.fn().mockResolvedValue({ id:19 }) };
    const publisher = { queueForRun: vi.fn() };
    const controller = new AutomationRepairsController(repairs as never,publisher as never);
    expect(await controller.publish(134,19)).toEqual({id:19});
    expect(repairs.requestFixForRun).toHaveBeenCalledWith(134,19);
    expect(repairs.getForRun).toHaveBeenCalledWith(134,19);
    expect(publisher.queueForRun).toHaveBeenCalledTimes(prepare ? 0 : 1);
  });
  it('requires test-run write scope for QA approval', () => {
    const scope = Reflect.getMetadata(REQUIRED_SCOPE_KEY,AutomationRepairsController.prototype.publish);
    expect(scope).toMatchObject({ scopes:[Scope.WRITE_TEST_RUNS] });
  });
});

describe('execution trace access', () => {
  it('requires test-run write permission and forwards exact run/job identifiers', () => {
    const repairs={traceForRun:vi.fn()};
    new AutomationRepairsController(repairs as never,{} as never).trace(134,20);
    expect(repairs.traceForRun).toHaveBeenCalledWith(134,20);
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY,AutomationRepairsController.prototype.trace)).toMatchObject({scopes:[Scope.WRITE_TEST_RUNS]});
  });
  it('passes the worker lease token and trace to the lease-fenced service', () => {
    const repairs={saveTrace:vi.fn()};const trace={version:1,calls:[],omittedCalls:0};
    new AutomationRepairsWorkerController(repairs as never,{} as never).trace(20,{leaseToken:'lease',trace});
    expect(repairs.saveTrace).toHaveBeenCalledWith(20,'lease',trace);
  });
});
