/** Transitional D-03/ARCH-04/05 joined-read seam; see the architecture decision record. */
export const AUTOMATION_HEALTH_EVIDENCE: unique symbol = Symbol('AutomationHealthEvidence');
export interface AutomationHealthEvidence {
  countScannedCandidates(): Promise<number>;
  findStaleTestCaseIds(inactivityDays: number): Promise<number[]>;
}
