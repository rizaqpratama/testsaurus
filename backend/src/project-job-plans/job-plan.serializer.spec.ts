import {
  GITHUB_DISPATCH_INPUTS_MAX_CHARS,
  importJobPlanYaml,
  normalizeJobPlanAutomation,
  parseJobPlanDispatchYaml,
  parseJobPlanYaml,
  serializeJobPlanDispatchYaml,
  serializeJobPlanYaml,
  validateJobPlanDocument,
} from './job-plan.serializer';
import type { JobPlanDocument } from '@testsaurus/shared';
import { applyCompiledRefsToDocument } from '@testsaurus/shared';

const sampleDocument = (): JobPlanDocument => ({
  dialect: 'python',
  id: '5',
  name: 'TESTSAURUS-PLAN-POC',
  env: [
    { key: 'NV_QA_BUILD_NAME', value: 'qa' },
    { key: 'NV_QA_PROJECT_ID', value: '5' },
    { key: 'NV_QA_PARALLEL', value: '1' },
    { key: 'NV_QA_PRIORITY', value: 'P0 or P1' },
    { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
  ],
  branches: [{
    branchName: 'master',
    automationMode: 'api',
    jobs: [
      {
        name: 'Phase4 P0 API smoke',
        phase: 'P0',
        routingGroups: [[1]],
        env: [
          { key: 'NV_QA_TEST_DATA', value: 'demo' },
          { key: 'NV_SYSTEM_ID', value: 'sg' },
        ],
      },
      {
        name: 'Phase4 P2 API follow-up',
        phase: 'P2',
        routingGroups: [[2]],
        env: [
          { key: 'NV_QA_TEST_DATA', value: 'demo' },
          { key: 'NV_SYSTEM_ID', value: 'sg' },
        ],
      },
    ],
  }],
});

describe('job-plan.serializer', () => {
  it('serializes Testsaurus dispatch marker without routing env rows', () => {
    const yaml = serializeJobPlanYaml('TESTSAURUS-PLAN-POC', sampleDocument());
    expect(yaml).toContain('NV_QA_TESTSAURUS_PLAN: "1"');
    expect(yaml).not.toContain('NV_QA_TAGS');
    expect(yaml).not.toContain('NV_QA_TESTSAURUS_REFS');
  });

  it('requires at least one routing group with tags on every job', () => {
    const document = sampleDocument();
    document.branches[0].jobs[0].routingGroups = [];
    expect(() => validateJobPlanDocument('TESTSAURUS-PLAN-POC', document)).toThrow(/routing group with tags/);
  });

  it('accepts legacy NV_QA_TAGS during import without routing tags', () => {
    const source = `id: 5
name: TESTSAURUS-PLAN-POC
env:
  - NV_QA_PROJECT_ID: "5"
  - NV_QA_AUTOMATION_MODE: api
branches:
  - branch_name: master
    job_configs:
      - name: Phase4 P0 API smoke
        phase: P0
        env:
          - NV_QA_TAGS: POC-1
          - NV_SYSTEM_ID: sg
`;
    const parsed = importJobPlanYaml(source);
    expect(parsed.document.branches[0].jobs[0].routingGroups).toEqual([]);
    expect(() => validateJobPlanDocument('TESTSAURUS-PLAN-POC', parsed.document, {
      requireJobTags: false,
      allowLegacyJobTags: true,
    })).not.toThrow();
  });

  it('rejects NV_QA_TAGS on stored document validation', () => {
    const document = sampleDocument();
    document.branches[0].jobs[0].env.push({ key: 'NV_QA_TAGS', value: 'POC-1' });
    expect(() => validateJobPlanDocument('TESTSAURUS-PLAN-POC', document)).toThrow(/must not set NV_QA_TAGS/);
  });

  it('rejects unknown project tags on save validation', () => {
    const document = sampleDocument();
    expect(() => validateJobPlanDocument('TESTSAURUS-PLAN-POC', document, {
      projectTagIds: new Set([1]),
    })).toThrow(/unknown tag #2/);
  });

  it('writes compiled refs onto dispatch yaml', () => {
    const compiled = applyCompiledRefsToDocument(sampleDocument(), 'master', {
      'Phase4 P0 API smoke': 'POC-1',
      'Phase4 P2 API follow-up': 'POC-3#0',
    });
    const yaml = serializeJobPlanDispatchYaml('TESTSAURUS-PLAN-POC', compiled);
    expect(yaml).toContain('NV_QA_TESTSAURUS_REFS: POC-1');
    expect(yaml).toContain('NV_QA_TESTSAURUS_REFS: POC-3#0');
    expect(yaml).not.toContain('NV_QA_TAGS');
  });

  it('reads assignment-based dispatch snapshots and preserves per-job compiled refs', () => {
    const document = sampleDocument();
    for (const job of document.branches[0].jobs) job.routingGroups = [];
    const compiled = applyCompiledRefsToDocument(document, 'master', {
      'Phase4 P0 API smoke': 'POC-1,POC-2',
      'Phase4 P2 API follow-up': 'POC-3#0',
    });
    const yaml = serializeJobPlanDispatchYaml('TESTSAURUS-PLAN-POC', compiled, { requireJobTags: false });

    const parsed = parseJobPlanDispatchYaml(yaml, 'TESTSAURUS-PLAN-POC');

    expect(parsed.branches[0].jobs.map((job) =>
      job.env.find((entry) => entry.key === 'NV_QA_TESTSAURUS_REFS')?.value,
    )).toEqual(['POC-1,POC-2', 'POC-3#0']);
    expect(() => parseJobPlanYaml(yaml, 'TESTSAURUS-PLAN-POC')).toThrow(/routing group with tags/);
    expect(() => parseJobPlanDispatchYaml(yaml, 'another-plan')).toThrow(/name must match/);
  });

  it('preserves empty compiled refs for jobs with no assigned cases in a dispatch', () => {
    const compiled = applyCompiledRefsToDocument(sampleDocument(), 'master', {
      'Phase4 P0 API smoke': '',
      'Phase4 P2 API follow-up': 'POC-3',
    });
    const parsed = parseJobPlanDispatchYaml(serializeJobPlanDispatchYaml('TESTSAURUS-PLAN-POC', compiled));

    expect(parsed.branches[0].jobs[0].env).toContainEqual({ key: 'NV_QA_TESTSAURUS_REFS', value: '' });
  });

  it('rejects duplicate env keys on a job', () => {
    const document = sampleDocument();
    document.branches[0].jobs[0].env.push({ key: 'NV_SYSTEM_ID', value: 'id' });
    expect(() => validateJobPlanDocument('TESTSAURUS-PLAN-POC', document)).toThrow(/duplicate key NV_SYSTEM_ID/);
  });

  it('exports dispatch payload within GitHub input limits', () => {
    expect(GITHUB_DISPATCH_INPUTS_MAX_CHARS).toBeGreaterThan(50_000);
    const yaml = serializeJobPlanYaml('TESTSAURUS-PLAN-POC', sampleDocument());
    expect(yaml.length).toBeLessThan(GITHUB_DISPATCH_INPUTS_MAX_CHARS);
  });

  it('normalizes branch automation modes', () => {
    const normalized = normalizeJobPlanAutomation(sampleDocument());
    expect(normalized.branches[0].automationMode).toBe('api');
    expect(normalized.branches[0].jobs.every(
      (job) => !job.env.some((entry) => entry.key === 'NV_QA_AUTOMATION_MODE'),
    )).toBe(true);
  });

  it('allows empty NV_QA_MOBILE_APP_URL in mobile plan env', () => {
    const document: JobPlanDocument = {
      ...sampleDocument(),
      name: 'mobile-plan',
      env: [
        { key: 'NV_QA_BUILD_NAME', value: 'qa' },
        { key: 'NV_QA_PROJECT_ID', value: '5' },
        { key: 'NV_QA_PARALLEL', value: '2' },
        { key: 'NV_QA_PRIORITY', value: 'HighPriority' },
        { key: 'NV_QA_FORCE_RERUN', value: '1' },
        { key: 'NV_QA_MAESTRO_HTML_REPORT', value: '0' },
        { key: 'NV_QA_MOBILE_APP_URL', value: '' },
        { key: 'NV_QA_MOBILE_APP_KEY', value: 'mart-app' },
        { key: 'NV_QA_MAESTRO_OUTPUT_SCRIPT', value: 'scripts/output.js' },
        { key: 'NV_QA_MAESTRO_EXPORT_SCRIPT', value: 'scripts/nvExportOutput.js' },
        { key: 'NV_QA_AUTOMATION_MODE', value: 'mobile' },
      ],
      branches: [{
        branchName: 'master',
        automationMode: 'mobile',
        jobs: [{
          name: 'Mobile job',
          phase: 'P2',
          routingGroups: [[1]],
          env: [
            { key: 'NV_QA_TEST_DATA', value: 'demo' },
            { key: 'NV_SYSTEM_ID', value: 'sg' },
          ],
        }],
      }],
    };
    expect(() => validateJobPlanDocument('mobile-plan', document, { requireJobTags: false })).not.toThrow();
  });
});
