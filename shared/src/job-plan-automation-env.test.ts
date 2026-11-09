import { describe, expect, it } from 'vitest';
import {
  applyAutomationModeToDocument,
  JOB_PLAN_PLAN_ENV_SUGGESTIONS,
  JOB_PLAN_AUTOMATION_MODES,
  buildDefaultExecutionLayout,
  normalizeJobPlanConcurrency,
  normalizeExecutionLayout,
  finalizeExecutionLayoutForSave,
  isValidJobPlanParallelism,
  applyAutomationModeToJobEnv,
  applyAutomationModeToPlanEnv,
  buildPlanEnvForMode,
  finalizeJobEnvForSave,
  finalizePlanEnvForSave,
  planEnvSuggestionsForMode,
} from './job-plan';

describe('automation mode env templates', () => {
  it.each(JOB_PLAN_AUTOMATION_MODES)('omits priority from new %s plans and editable settings', (mode) => {
    const env = buildPlanEnvForMode(mode, '5');
    expect(env.some((entry) => entry.key === 'NV_QA_PRIORITY')).toBe(false);
    expect(buildDefaultExecutionLayout('5', mode, 'run-plan').planEnv).toEqual(expect.arrayContaining(env));
    expect(planEnvSuggestionsForMode(mode)).not.toContain('NV_QA_PRIORITY');
    expect(JOB_PLAN_PLAN_ENV_SUGGESTIONS).not.toContain('NV_QA_PRIORITY');
    const legacy = [...env, { key: 'NV_QA_PRIORITY', value: 'P0' }];
    expect(applyAutomationModeToPlanEnv(legacy, mode, { projectId: '5' })).toEqual(env);
    expect(finalizePlanEnvForSave(legacy, mode, '5'))
      .toEqual(finalizePlanEnvForSave(env, mode, '5'));
  });

  it('builds api plan env defaults', () => {
    const env = buildPlanEnvForMode('api', '5');
    expect(env.find((entry) => entry.key === 'NV_QA_AUTOMATION_MODE')?.value).toBe('api');
    expect(env.find((entry) => entry.key === 'NV_QA_PROJECT_ID')?.value).toBe('5');
    expect(env.find((entry) => entry.key === 'NV_QA_BUILD_NAME')?.value).toBe('qa');
    expect(env.find((entry) => entry.key === 'MYSQL_HOST')).toBeUndefined();
    expect(env.find((entry) => entry.key === 'NV_QA_MOBILE_APP_URL')).toBeUndefined();
  });

  it('builds mobile plan env defaults', () => {
    const env = buildPlanEnvForMode('mobile', '8');
    expect(env.find((entry) => entry.key === 'NV_QA_MOBILE_APP_URL')).toBeTruthy();
    expect(env.find((entry) => entry.key === 'NV_QA_FORCE_RERUN')).toBeUndefined();
    expect(env.find((entry) => entry.key === 'MYSQL_HOST')).toBeUndefined();
  });

  it('drops foreign mode keys when switching api to mobile', () => {
    const env = applyAutomationModeToPlanEnv(
      [
        { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
        { key: 'MYSQL_HOST', value: '10.80.0.3' },
        { key: 'NV_QA_BUILD_NAME', value: 'custom-build' },
      ],
      'mobile',
    );

    expect(env.find((entry) => entry.key === 'MYSQL_HOST')).toBeUndefined();
    expect(env.find((entry) => entry.key === 'NV_QA_MOBILE_APP_KEY')?.value).toBe('driver-app');
    expect(env.find((entry) => entry.key === 'NV_QA_BUILD_NAME')?.value).toBe('custom-build');
  });

  it('fills missing job env keys without overwriting user values', () => {
    expect(applyAutomationModeToJobEnv([], 'api')).toEqual([
      { key: 'NV_SYSTEM_ID', value: '' },
      { key: 'NV_QA_TEST_DATA', value: '' },
      { key: 'NV_QA_PARALLEL', value: '1' },
    ]);

    expect(applyAutomationModeToJobEnv([{ key: 'NV_SYSTEM_ID', value: 'vn' }], 'api')).toEqual([
      { key: 'NV_SYSTEM_ID', value: 'vn' },
      { key: 'NV_QA_TEST_DATA', value: '' },
      { key: 'NV_QA_PARALLEL', value: '1' },
    ]);
  });

  it('prepopulates required settings and worker counts on api and web jobs', () => {
    for (const mode of ['api', 'web'] as const) {
      expect(applyAutomationModeToJobEnv([], mode).map((entry) => entry.key)).toEqual([
        'NV_SYSTEM_ID',
        'NV_QA_TEST_DATA',
        'NV_QA_PARALLEL',
      ]);
    }
  });

  it('prepopulates mobile farm lease vars on mobile jobs', () => {
    expect(applyAutomationModeToJobEnv([], 'mobile')).toEqual([
      { key: 'NV_SYSTEM_ID', value: '' },
      { key: 'NV_QA_TEST_DATA', value: '' },
      { key: 'NV_QA_PARALLEL', value: '1' },
      { key: 'NV_QA_MOBILE_FARM_APP_REF', value: '' },
      { key: 'NV_QA_MOBILE_FARM_DURATION_SECONDS', value: '' },
      { key: 'NV_QA_MOBILE_FARM_WAIT_TIMEOUT_SECONDS', value: '' },
    ]);
  });

  it('drops empty optional mobile farm vars on save', () => {
    expect(finalizeJobEnvForSave([
      { key: 'NV_SYSTEM_ID', value: 'sg' },
      { key: 'NV_QA_TEST_DATA', value: 'qa-sg-config' },
      { key: 'NV_QA_MOBILE_FARM_APP_REF', value: '' },
      { key: 'NV_QA_MOBILE_FARM_DURATION_SECONDS', value: '' },
      { key: 'NV_QA_MOBILE_FARM_WAIT_TIMEOUT_SECONDS', value: '' },
    ], 'mobile')).toEqual([
      { key: 'NV_SYSTEM_ID', value: 'sg' },
      { key: 'NV_QA_TEST_DATA', value: 'qa-sg-config' },
      { key: 'NV_QA_PARALLEL', value: '1' },
    ]);

    expect(finalizeJobEnvForSave([
      { key: 'NV_SYSTEM_ID', value: 'sg' },
      { key: 'NV_QA_TEST_DATA', value: 'qa-sg-config' },
      { key: 'NV_QA_MOBILE_FARM_APP_REF', value: 'nv-driver-app:latest' },
      { key: 'NV_QA_MOBILE_FARM_DURATION_SECONDS', value: '7500' },
      { key: 'NV_QA_MOBILE_FARM_WAIT_TIMEOUT_SECONDS', value: '300' },
    ], 'mobile')).toEqual([
      { key: 'NV_SYSTEM_ID', value: 'sg' },
      { key: 'NV_QA_TEST_DATA', value: 'qa-sg-config' },
      { key: 'NV_QA_PARALLEL', value: '1' },
      { key: 'NV_QA_MOBILE_FARM_APP_REF', value: 'nv-driver-app:latest' },
      { key: 'NV_QA_MOBILE_FARM_DURATION_SECONDS', value: '7500' },
      { key: 'NV_QA_MOBILE_FARM_WAIT_TIMEOUT_SECONDS', value: '300' },
    ]);
  });

  it('drops extra job env rows and preserves the two required keys', () => {
    expect(applyAutomationModeToJobEnv([
      { key: 'NV_SYSTEM_ID', value: 'vn' },
      { key: 'NV_QA_TEST_DATA', value: 'qa-vn-config' },
      { key: 'CUSTOM', value: 'ignored' },
      { key: '', value: '' },
    ], 'api')).toEqual([
      { key: 'NV_SYSTEM_ID', value: 'vn' },
      { key: 'NV_QA_TEST_DATA', value: 'qa-vn-config' },
      { key: 'NV_QA_PARALLEL', value: '1' },
    ]);
  });

  it('drops extra plan env rows and keeps mode template keys', () => {
    expect(applyAutomationModeToPlanEnv([
      { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
      { key: 'NV_QA_BUILD_NAME', value: 'nightly' },
      { key: 'MYSQL_HOST', value: '10.80.0.3' },
      { key: 'CUSTOM', value: 'ignored' },
    ], 'api')).toEqual([
      { key: 'NV_QA_BUILD_NAME', value: 'nightly' },
      { key: 'MAX_PARALLEL', value: '1' },
      { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
    ]);
  });

  it('updates document branch mode and job env together', () => {
    const next = applyAutomationModeToDocument({
      id: '5',
      env: [{ key: 'NV_QA_AUTOMATION_MODE', value: 'api' }],
      branches: [{
        branchName: 'master',
        automationMode: 'api',
        jobs: [{
          name: 'Job',
          phase: 'P2',
          routingGroups: [[1]],
          env: [{ key: 'NV_SYSTEM_ID', value: 'sg' }],
        }],
      }],
    }, 'mobile');

    expect(next.env.find((entry) => entry.key === 'NV_QA_MOBILE_APP_URL')).toBeTruthy();
    expect(next.branches[0]?.automationMode).toBe('mobile');
    expect(next.branches[0]?.jobs[0]?.env.find((entry) => entry.key === 'NV_QA_TEST_DATA')?.value)
      .toBe('');
    expect(next.branches[0]?.jobs[0]?.env.find((entry) => entry.key === 'NV_QA_MOBILE_FARM_APP_REF')?.value)
      .toBe('');
  });

  it('drops empty optional mobile plan env keys on finalize', () => {
    const env = finalizePlanEnvForSave(
      applyAutomationModeToPlanEnv([], 'mobile', { projectId: '5' }),
      'mobile',
      '5',
    );
    expect(env.find((entry) => entry.key === 'NV_QA_MOBILE_APP_URL')).toBeUndefined();
    expect(env.find((entry) => entry.key === 'NV_QA_MOBILE_APP_KEY')?.value).toBe('driver-app');
  });

  it('keeps NV_QA_MOBILE_APP_URL when set', () => {
    const env = finalizePlanEnvForSave(
      [{ key: 'NV_QA_MOBILE_APP_URL', value: 'https://example.com/app.apk' }],
      'mobile',
      '5',
    );
    expect(env.find((entry) => entry.key === 'NV_QA_MOBILE_APP_URL')?.value)
      .toBe('https://example.com/app.apk');
  });

  it('lists mode-specific plan env suggestions', () => {
    expect(planEnvSuggestionsForMode('api')).toContain('NV_QA_BUILD_NAME');
    expect(planEnvSuggestionsForMode('api')).not.toContain('MYSQL_HOST');
    expect(planEnvSuggestionsForMode('mobile')).toContain('NV_QA_MOBILE_APP_URL');
    expect(planEnvSuggestionsForMode('web')).not.toContain('MYSQL_HOST');
  });
});


describe('plan and job concurrency', () => {
  it('keeps host limits on plans and worker counts on jobs in every mode', () => {
    for (const mode of ['api', 'web', 'mobile'] as const) {
      const planEnv = buildPlanEnvForMode(mode, '5');
      expect(planEnv).toContainEqual({ key: 'MAX_PARALLEL', value: '1' });
      expect(planEnv.some((entry) => entry.key === 'NV_QA_PARALLEL')).toBe(false);
      expect(applyAutomationModeToJobEnv([], mode)).toContainEqual({ key: 'NV_QA_PARALLEL', value: '1' });
    }
  });

  it('moves legacy defaults to jobs while preserving job overrides and the host fallback', () => {
    const planEnv = [{ key: 'NV_QA_PARALLEL', value: '3' }];
    const jobs = [{ env: [] }, { env: [{ key: 'NV_QA_PARALLEL', value: '2' }] }];
    const before = structuredClone({ planEnv, jobs });
    const result = normalizeJobPlanConcurrency(planEnv, jobs);
    expect(result.planEnv).toEqual([]);
    expect(result.jobs.map((job) => job.env)).toEqual([
      [{ key: 'NV_QA_PARALLEL', value: '3' }], [{ key: 'NV_QA_PARALLEL', value: '2' }],
    ]);
    expect({ planEnv, jobs }).toEqual(before);
  });

  it('preserves independent values when saving an editable legacy layout', () => {
    const layout = normalizeExecutionLayout({
      planKey: 'plan', planEnv: [{ key: 'MAX_PARALLEL', value: '2' }, { key: 'NV_QA_PARALLEL', value: '3' }],
      jobs: [{ name: 'Job 1', phase: 'P2', env: [], assignments: [] }],
    });
    const saved = finalizeExecutionLayoutForSave(layout, '5', 'api');
    expect(saved.planEnv).toContainEqual({ key: 'MAX_PARALLEL', value: '2' });
    expect(saved.planEnv.some((entry) => entry.key === 'NV_QA_PARALLEL')).toBe(false);
    expect(saved.jobs[0].env).toContainEqual({ key: 'NV_QA_PARALLEL', value: '3' });
  });

  it.each(['', '0', '-1', '1.5', 'auto', '9007199254740992'])('rejects invalid worker counts %s', (value) => {
    expect(isValidJobPlanParallelism(value)).toBe(false);
  });
});
