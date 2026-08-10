import { BadRequestException } from '@nestjs/common';

/**
 * Trims a user-facing name and refuses one that is nothing but whitespace.
 *
 * `@IsNotEmpty()` validates the *untrimmed* value, so `"   "` sails past it and
 * would otherwise be stored as an empty string. Trimming lives here rather than
 * in a DTO `@Transform` because test cases and folders are also created by
 * callers that never cross the HTTP boundary — the Cucumber import and the AI
 * chat/Jira graph nodes call the services directly, where no pipe runs.
 *
 * Note this is stricter than the `BTRIM` used by the duplicate-title query:
 * `String.prototype.trim` also strips tabs, newlines and non-breaking spaces.
 */
export function normalizeName(value: string, fieldLabel: string): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) throw new BadRequestException(`${fieldLabel} is required`);
  return trimmed;
}

/**
 * Trims without rejecting — for writes that are replaying stored data rather
 * than accepting user input, where one blank name must not fail the whole
 * operation (backup restore).
 */
export function normalizeNameLoose(value: string | null | undefined): string {
  return value?.trim() ?? '';
}
