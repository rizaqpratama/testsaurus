import { BadRequestException } from '@nestjs/common';

export interface TestRunArchivalCriteria {
  olderThanDays: number;
  statusMode?: string | null;
  statuses?: string[];
  nameMode?: string | null;
  namePattern?: string | null;
}

/** Rejects archival criteria that would never match or could not be evaluated. */
export function assertArchivalCriteria(criteria: TestRunArchivalCriteria): void {
  if (!Number.isInteger(criteria.olderThanDays) || criteria.olderThanDays <= 0) {
    throw new BadRequestException('olderThanDays must be a positive integer');
  }

  if (criteria.statusMode && (!criteria.statuses || criteria.statuses.length === 0)) {
    throw new BadRequestException('statuses must be provided when statusMode is configured');
  }

  if (criteria.nameMode && !criteria.namePattern) {
    throw new BadRequestException('namePattern must be provided when nameMode is configured');
  }

  if (criteria.namePattern) {
    try {
      new RegExp(criteria.namePattern, 'i');
    } catch {
      throw new BadRequestException('namePattern must be a valid regular expression');
    }
  }
}
