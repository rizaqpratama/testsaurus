export const SCHEDULE_PAYLOAD_POLICY: unique symbol = Symbol('SCHEDULE_PAYLOAD_POLICY');

/** Business-owned payload policy registered with the technical scheduler. */
export interface SchedulePayloadPolicy {
  readonly [SCHEDULE_PAYLOAD_POLICY]: true;
  supports(jobType: string): boolean;
  normalize(payload: Record<string, unknown> | null | undefined): Record<string, unknown> | null;
  normalizeOnUnchangedUpdate?: boolean;
  prepareUpdate?(previous: Record<string, unknown> | null, patch: Record<string, unknown>): Record<string, unknown>;
}
