import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { AutomationRepairsController } from './automation-repairs.controller';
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
