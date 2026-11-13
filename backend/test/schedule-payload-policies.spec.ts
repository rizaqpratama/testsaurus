import { BadRequestException } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { SchedulePayloadPolicyRegistry } from '../src/platform/scheduling/schedule-payload-policy.registry';
import { AutomationHealthSchedulePayloadPolicy } from '../src/test-management/adapters/automation-health-schedule-payload.policy';
import { GithubDispatchSchedulePayloadPolicy } from '../src/test-execution/domain/github-dispatch-schedule-payload.policy';
import { GithubBuildReconcileSchedulePayloadPolicy } from '../src/test-execution/domain/github-build-reconcile-schedule-payload.policy';
import { HungBuildCleanupSchedulePayloadPolicy } from '../src/test-execution/domain/hung-build-cleanup-schedule-payload.policy';
import { TaskDiscovery } from '../src/platform/scheduling/task-discovery';
import { TaskRegistry } from '../src/platform/scheduling/task-registry';
import { SchedulerService } from '../src/platform/scheduling/scheduler.service';

function registry(): SchedulePayloadPolicyRegistry {
  const registry = new SchedulePayloadPolicyRegistry();
  registry.register(new AutomationHealthSchedulePayloadPolicy());
  registry.register(new GithubDispatchSchedulePayloadPolicy());
  registry.register(new HungBuildCleanupSchedulePayloadPolicy());
  registry.register(new GithubBuildReconcileSchedulePayloadPolicy());
  return registry;
}

describe('business schedule payload policies', () => {
  it('preserves cleanup defaults, validates thresholds, and passes through unrelated jobs', () => {
    const policies = registry();
    expect(policies.normalize('hung-build-cleanup', null)).toEqual({ maxAgeHours: 24 });
    expect(policies.normalize('hung-build-cleanup', { maxAgeHours: 48 })).toEqual({ maxAgeHours: 48 });
    for (const maxAgeHours of [0, -1, 1.5, '24', null, true, 8761, Number.MAX_VALUE]) {
      expect(() => policies.normalize('hung-build-cleanup', { maxAgeHours })).toThrow(BadRequestException);
    }
    expect(policies.normalize('test-run-archival', { policyId: 'abc' })).toEqual({ policyId: 'abc' });
  });

  it('keeps health and GitHub validation and update policies with their owners', () => {
    const policies = registry();
    expect(policies.normalize('test-case-automation-health-check', { inactivityDays: 7 })).toEqual({ inactivityDays: 7 });
    expect(() => policies.normalize('test-case-automation-health-check', { inactivityDays: 0 })).toThrow(BadRequestException);
    expect(policies.normalize('github-test-run-dispatch', { projectId: 1, testRunId: 2, actorUserId: 3 }))
      .toEqual({ projectId: 1, testRunId: 2, actorUserId: 3 });
    expect(() => policies.normalize('github-test-run-dispatch', { projectId: 1 })).toThrow(BadRequestException);
    const policy = policies.get('github-test-run-dispatch');
    expect(policy?.prepareUpdate?.({ projectId: 1, testRunId: 2, actorUserId: 3 }, { projectId: 8, testRunId: 9, actorUserId: 4 }))
      .toEqual({ projectId: 1, testRunId: 2, actorUserId: 4 });
    expect(policy?.normalizeOnUnchangedUpdate).toBe(true);
  });

  it('defaults and validates the GitHub build reconcile grace period', () => {
    const policies = registry();
    expect(policies.normalize('github-build-reconcile', null)).toEqual({ graceMinutes: 5 });
    expect(policies.normalize('github-build-reconcile', { graceMinutes: 15 })).toEqual({ graceMinutes: 15 });
    for (const graceMinutes of [0, 1.5, '5', null, 1441]) {
      expect(() => policies.normalize('github-build-reconcile', { graceMinutes })).toThrow(BadRequestException);
    }
  });
  it('discovers business-owned policies through Nest providers', async () => {
    const module = await Test.createTestingModule({
      imports: [DiscoveryModule],
      providers: [
        TaskDiscovery,
        TaskRegistry,
        SchedulePayloadPolicyRegistry,
        HungBuildCleanupSchedulePayloadPolicy,
        GithubDispatchSchedulePayloadPolicy,
        AutomationHealthSchedulePayloadPolicy,
      ],
    }).compile();
    await module.init();
    const discovered = module.get(SchedulePayloadPolicyRegistry);
    expect(discovered.normalize('hung-build-cleanup', null)).toEqual({ maxAgeHours: 24 });
    expect(discovered.normalize('test-case-automation-health-check', { inactivityDays: 7 })).toEqual({ inactivityDays: 7 });
    await module.close();
  });

  it('keeps GitHub schedule identity fields on update and normalizes the merged payload', async () => {
    const stored = {
      id: 'schedule-1', jobType: 'github-test-run-dispatch',
      payload: { projectId: 1, testRunId: 2, actorUserId: 3 },
    };
    const scheduleRepo = {
      findOne: vi.fn().mockResolvedValue(stored),
      save: vi.fn(async (value) => value),
    };
    const scheduler = new SchedulerService(scheduleRepo as never, {} as never, {} as never, {} as never, registry());
    (scheduler as any).syncScheduleToCron = vi.fn().mockResolvedValue(undefined);
    const updated = await scheduler.update(stored.id, {
      payload: { projectId: 8, testRunId: 9, actorUserId: 4 },
    });
    expect(updated.payload).toEqual({ projectId: 1, testRunId: 2, actorUserId: 4 });
    expect(scheduleRepo.save).toHaveBeenCalledOnce();
  });
});
