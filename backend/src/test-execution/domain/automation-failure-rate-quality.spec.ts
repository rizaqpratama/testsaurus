import { AutomationFailureRateQuality } from './automation-failure-rate-quality';

describe('Automation failure rate availability', () => {
  let quality: AutomationFailureRateQuality;
  let snapshots: any, selections: any, settings: any;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T12:00:00Z'));
    snapshots = { findOne: vi.fn() };
    selections = { find: vi.fn() };
    settings = { findOne: vi.fn() };
    quality = new AutomationFailureRateQuality(selections, snapshots, settings);
  });
  afterEach(() => vi.useRealTimers());
  it('preserves availability states and adds a compatible snapshot identity', async () => {
    selections.find.mockResolvedValue([]);
    expect((await quality.quality(7)).availability).toBe('not_configured');
    selections.find.mockResolvedValue([{}]);
    snapshots.findOne.mockResolvedValue(null);
    expect((await quality.quality(7)).availability).toBe('awaiting_refresh');
    const snapshot = {
      id: 9,
      calculatedAt: new Date(),
      contributingRunCount: 0,
      executedCount: 0,
      failedCount: 0,
      errorCount: 0,
      failureRate: null,
    };
    snapshots.findOne.mockResolvedValue(snapshot);
    settings.findOne.mockResolvedValue(null);
    expect(await quality.quality(7)).toMatchObject({
      availability: 'no_eligible_results',
      snapshotId: 9,
      failureRate: null,
    });
    snapshots.findOne.mockResolvedValue({
      ...snapshot,
      contributingRunCount: 1,
      failureRate: '12.3456',
    });
    expect((await quality.quality(7)).availability).toBe('ready');
    settings.findOne.mockResolvedValue({ updatedAt: new Date(Date.now() + 1) });
    expect((await quality.quality(7)).availability).toBe('stale');
    settings.findOne.mockResolvedValue(null);
    snapshots.findOne.mockResolvedValue({
      ...snapshot,
      calculatedAt: new Date(Date.now() - 26 * 3600000 - 1),
    });
    expect((await quality.quality(7)).availability).toBe('stale');
  });
});
