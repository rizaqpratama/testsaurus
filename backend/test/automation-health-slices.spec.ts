import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTOMATION_HEALTH_CHECK_ACTOR_SUB } from '../src/automation-health-check/automation-health-check.constants';
import { AutomationHealthCheckPartialFailureError } from '../src/automation-health-check/automation-health-check.errors';
import { automationHealthFixture } from './fixtures/automation-health.fixture';

describe('AutomationHealthCheckService', () => {
  let dataSource: { query: ReturnType<typeof vi.fn> };
  let testCasesService: {
    findOne: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let service: ReturnType<typeof automationHealthFixture>;

  beforeEach(() => {
    dataSource = { query: vi.fn() };
    testCasesService = {
      findOne: vi.fn(),
      update: vi.fn(),
    };
    service = automationHealthFixture(dataSource as never, testCasesService as never);
  });

  describe('parseInactivityDays', () => {
    it('defaults to 14 when payload is empty', () => {
      expect(service.parseInactivityDays(null)).toBe(14);
      expect(service.parseInactivityDays({})).toBe(14);
    });

    it('accepts a valid integer', () => {
      expect(service.parseInactivityDays({ inactivityDays: 7 })).toBe(7);
    });

    it('rejects values below 1', () => {
      expect(() => service.parseInactivityDays({ inactivityDays: 0 })).toThrow(BadRequestException);
      expect(() => service.parseInactivityDays({ inactivityDays: -3 })).toThrow(BadRequestException);
    });

    it('rejects non-integers', () => {
      expect(() => service.parseInactivityDays({ inactivityDays: 1.5 })).toThrow(BadRequestException);
      expect(() => service.parseInactivityDays({ inactivityDays: 'abc' })).toThrow(BadRequestException);
    });
  });

  describe('findStaleTestCaseIds', () => {
    it('passes inactivity days and qualifying statuses to the query', async () => {
      dataSource.query.mockResolvedValue([{ id: 10 }, { id: 11 }]);
      const ids = await service.findStaleTestCaseIds(3);
      expect(ids).toEqual([10, 11]);
      expect(dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('github_projects'),
        [3, ['passed', 'failed', 'error', 'other', 'completed']],
      );
    });
  });

  describe('run', () => {
    it('flips stale auto cases and returns counts', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ count: '5' }])
        .mockResolvedValueOnce([{ id: 21 }, { id: 22 }]);
      testCasesService.findOne
        .mockResolvedValueOnce({ id: 21, automationTestCoverage: 'auto' })
        .mockResolvedValueOnce({ id: 22, automationTestCoverage: 'auto' });
      testCasesService.update.mockResolvedValue({});

      const result = await service.run(14);

      expect(result).toEqual({
        scanned: 5,
        stale: 2,
        flipped: 2,
        healthy: 3,
        unchanged: 0,
        errors: 0,
      });
      expect(testCasesService.update).toHaveBeenNthCalledWith(
        1,
        21,
        { automationTestCoverage: 'stale' },
        { id: null, sub: AUTOMATION_HEALTH_CHECK_ACTOR_SUB },
        {
          action: 'scheduled_health_check',
          reason: 'No qualifying GitHub execution within the last 14 day(s).',
          inactivityDays: 14,
        },
      );
    });

    it('counts stale cases that are no longer auto as unchanged', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ count: '2' }])
        .mockResolvedValueOnce([{ id: 30 }]);
      testCasesService.findOne.mockResolvedValueOnce({ id: 30, automationTestCoverage: 'stale' });

      const result = await service.run(14);

      expect(result).toEqual({
        scanned: 2,
        stale: 1,
        flipped: 0,
        healthy: 1,
        unchanged: 1,
        errors: 0,
      });
      expect(testCasesService.update).not.toHaveBeenCalled();
    });

    it('throws when any flip fails so the schedule execution is marked failed', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ count: '2' }])
        .mockResolvedValueOnce([{ id: 40 }, { id: 41 }]);
      testCasesService.findOne
        .mockResolvedValueOnce({ id: 40, automationTestCoverage: 'auto' })
        .mockResolvedValueOnce({ id: 41, automationTestCoverage: 'auto' });
      testCasesService.update
        .mockRejectedValueOnce(new Error('db down'))
        .mockResolvedValueOnce({});

      await expect(service.run(14)).rejects.toBeInstanceOf(AutomationHealthCheckPartialFailureError);
    });
  });
});
