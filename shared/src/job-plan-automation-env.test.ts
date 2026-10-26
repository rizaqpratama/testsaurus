import { describe, expect, it } from 'vitest';
import {
  applyAutomationModeToDocument,
  applyAutomationModeToJobEnv,
  applyAutomationModeToPlanEnv,
  buildPlanEnvForMode,
  finalizeJobEnvForSave,
  finalizePlanEnvForSave,
  planEnvSuggestionsForMode,
} from './job-plan';

describe('automation mode env templates', () => {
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
    ]);

    expect(applyAutomationModeToJobEnv([{ key: 'NV_SYSTEM_ID', value: 'vn' }], 'api')).toEqual([
      { key: 'NV_SYSTEM_ID', value: 'vn' },
      { key: 'NV_QA_TEST_DATA', value: '' },
    ]);
  });

  it('only prepopulates NV_SYSTEM_ID and NV_QA_TEST_DATA on api and web jobs', () => {
    for (const mode of ['api', 'web'] as const) {
      expect(applyAutomationModeToJobEnv([], mode).map((entry) => entry.key)).toEqual([
        'NV_SYSTEM_ID',
        'NV_QA_TEST_DATA',
      ]);
    }
  });

  it('prepopulates mobile farm lease vars on mobile jobs', () => {
    expect(applyAutomationModeToJobEnv([], 'mobile')).toEqual([
      { key: 'NV_SYSTEM_ID', value: '' },
      { key: 'NV_QA_TEST_DATA', value: '' },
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
      { key: 'NV_QA_PARALLEL', value: '1' },
      { key: 'NV_QA_PRIORITY', value: 'P0 or HighPriority' },
      { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
      { key: 'NV_QA_TESTSAURUS_ATTEMPTS', value: '1' },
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
