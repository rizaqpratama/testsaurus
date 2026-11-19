import { BadRequestException } from '@nestjs/common';
import { parseInactivityDaysFromPayload } from '@testsaurus/shared';

export function parseAutomationHealthInactivityDays(payload: unknown): number {
    try {
      return parseInactivityDaysFromPayload(payload);
    } catch {
      throw new BadRequestException('inactivityDays must be an integer >= 1');
    }
  }
