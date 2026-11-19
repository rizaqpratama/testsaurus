import { Injectable } from '@nestjs/common';
import { AutomationHealthCheckResult } from '@testsaurus/shared';
import { parseAutomationHealthInactivityDays } from '../domain/automation-health-policy';
import { RunAutomationHealthCheckUseCase } from '../features/run-automation-health-check/run-automation-health-check.use-case';

@Injectable()
export class CatalogMaintenanceFacade {
  constructor(private readonly health: RunAutomationHealthCheckUseCase) {}
  parseInactivityDays(payload: unknown): number { return parseAutomationHealthInactivityDays(payload); }
  run(inactivityDays: number): Promise<AutomationHealthCheckResult> { return this.health.execute({ inactivityDays }); }
}
