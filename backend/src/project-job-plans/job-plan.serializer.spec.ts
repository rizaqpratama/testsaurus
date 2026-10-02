import { BadRequestException } from '@nestjs/common';
import {
  GITHUB_DISPATCH_INPUTS_MAX_CHARS,
  importJobPlanYaml,
  normalizeJobPlanAutomation,
  parseJobPlanYaml,
  serializeJobPlanYaml,
  validateJobPlanDocument,
} from './job-plan.serializer';
import type { JobPlanDocument } from '@testsaurus/shared';

const QAFM_HDFE_FIXTURE = `id: 9
name: QAFM-HDFE
env:
  - NV_QA_BUILD_NAME: HP DA FM
  - NV_QA_PROJECT_ID: "9"
  - NV_QA_PARALLEL: "1"
  - NV_QA_PRIORITY: HighPriority
  - NV_QA_AUTOMATION_MODE: mobile
  - NV_QA_FORCE_RERUN: "1"
branches:
  - branch_name: master
    job_configs:
      - name: HP - ID - DP Pickup
        phase: P2
        env:
          - NV_QA_TEST_DATA: qa-id-config
          - NV_QA_TAGS: "NinjaPoint and FM"
          - NV_SYSTEM_ID: id
      - name: HP - SG - View and Filter PA Job 1
        phase: P2
        env:
          - NV_QA_TEST_DATA: qa-sg-config
          - NV_QA_TAGS: PickupAppointment
          - NV_SYSTEM_ID: sg
`;

const OPERATOR_FIXTURE = `project_id: 8
env:
  - MYSQL_ENV: qa
  - QA_PRIORITY: '@HighPriority'
branches:
  - branch_name: master
    job_configs:
      - name: Driver Strength
        phase: P2
        env:
          - QA_ENV: driver-fleet-qa-sg
          - QA_TAGS: '@DriverStrengthV2'
          - SYSTEM_ID: sg
`;

describe('job-plan.serializer', () => {
  it('round-trips a driver-app fixture', () => {
    const document = parseJobPlanYaml(QAFM_HDFE_FIXTURE, 'QAFM-HDFE');
    expect(document.dialect).toBe('python');
    expect(document.id).toBe('9');
    expect(document.name).toBe('QAFM-HDFE');
    expect(document.branches[0].jobs).toHaveLength(2);
    expect(document.branches[0].jobs[0].env.map((entry) => entry.key)).toEqual([
      'NV_QA_TEST_DATA',
      'NV_QA_TAGS',
      'NV_SYSTEM_ID',
    ]);

    const yaml = serializeJobPlanYaml('QAFM-HDFE', document);
    const roundTrip = parseJobPlanYaml(yaml, 'QAFM-HDFE');
    expect(roundTrip).toEqual(document);
  });

  it('rejects project_id documents', () => {
    expect(() => importJobPlanYaml(OPERATOR_FIXTURE, 'QALM-ROLP1EX')).toThrow(/project_id/);
  });

  it('round-trips a DEMO-QAX plan with one automation mode per branch', () => {
    const source = `id: 5
name: DEMO-QAX
env:
  - NV_QA_PROJECT_ID: "5"
  - NV_QA_AUTOMATION_MODE: api
branches:
  - branch_name: master
    job_configs:
      - name: Order Create API
        phase: P2
        env:
          - NV_QA_TAGS: oc and api
          - NV_SYSTEM_ID: sg
      - name: Sorting Operator V2
        phase: P2
        env:
          - NV_QA_TAGS: sorting and web
          - NV_SYSTEM_ID: sg
`;
    const imported = importJobPlanYaml(source);
    expect(imported.key).toBe('DEMO-QAX');
    expect(imported.document.id).toBe('5');
    expect(imported.document.branches[0].automationMode).toBe('api');
    expect(imported.document.branches[0].jobs.every(
      (job) => !job.env.some((entry) => entry.key === 'NV_QA_AUTOMATION_MODE'),
    )).toBe(true);

    const yaml = serializeJobPlanYaml('DEMO-QAX', imported.document);
    expect(yaml).toContain('id: 5');
    expect(yaml).toContain('name: DEMO-QAX');
    expect(yaml).not.toContain('project_id');
    expect(importJobPlanYaml(yaml).document).toEqual(imported.document);
  });

  it('rejects mixed automation modes within one branch', () => {
    const source = `id: 5
name: DEMO-QAX
env:
  - NV_QA_AUTOMATION_MODE: api
branches:
  - branch_name: master
    job_configs:
      - name: API job
        phase: P2
        env:
          - NV_QA_TAGS: api
      - name: Web job
        phase: P2
        env:
          - NV_QA_TAGS: web
          - NV_QA_AUTOMATION_MODE: web
`;
    expect(() => importJobPlanYaml(source)).toThrow(/mixes automation modes/);
  });

  it('serializes branch mode overrides on every job when the branch differs from plan env', () => {
    const document = normalizeJobPlanAutomation({
      dialect: 'python',
      id: '5',
      name: 'DEMO-QAX',
      env: [
        { key: 'NV_QA_PROJECT_ID', value: '5' },
        { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
      ],
      branches: [
        {
          branchName: 'master',
          automationMode: 'api',
          jobs: [{
            name: 'API job',
            phase: 'P2',
            env: [{ key: 'NV_QA_TAGS', value: 'oc and api' }],
          }],
        },
        {
          branchName: 'web-release',
          automationMode: 'web',
          jobs: [{
            name: 'Web job',
            phase: 'P2',
            env: [{ key: 'NV_QA_TAGS', value: 'sorting and web' }],
          }],
        },
      ],
    });
    const yaml = serializeJobPlanYaml('DEMO-QAX', document);
    expect(yaml).toContain('branch_name: web-release');
    expect(yaml).toContain('NV_QA_AUTOMATION_MODE: web');
  });

  it('writes id into NV_QA_PROJECT_ID', () => {
    const imported = importJobPlanYaml(`id: 9
name: QAFM-HDFE
env:
  - NV_QA_AUTOMATION_MODE: mobile
branches:
  - branch_name: master
    job_configs:
      - name: Pickup
        phase: P2
        env:
          - NV_QA_TAGS: PickupAppointment
`);
    expect(imported.document.env.find((entry) => entry.key === 'NV_QA_PROJECT_ID')?.value).toBe('9');
  });

  it('round-trips queues on a Python plan', () => {
    const source = `id: 5
name: DEMO-QAX
env:
  - NV_QA_PROJECT_ID: "5"
branches:
  - branch_name: master
    job_configs:
      - name: Stage One
        phase: P2
        queue: Stage 1
        env:
          - NV_QA_TAGS: first
      - name: Stage Two
        phase: P2
        queue: Stage 2
        env:
          - NV_QA_TAGS: second
`;
    const imported = importJobPlanYaml(source);
    expect(imported.document.branches[0].jobs.map((job) => job.queue)).toEqual(['Stage 1', 'Stage 2']);
    const yaml = serializeJobPlanYaml('DEMO-QAX', imported.document);
    expect(yaml).toContain('queue: Stage 1');
    expect(yaml).toContain('queue: Stage 2');
    expect(importJobPlanYaml(yaml).document).toEqual(imported.document);
  });

  it('defaults a missing phase to P2', () => {
    const imported = importJobPlanYaml(`id: 5
name: DEMO-QAX
env: []
branches:
  - branch_name: master
    job_configs:
      - name: Order Create API
        env:
          - NV_QA_TAGS: oc and api
`);
    expect(imported.document.branches[0].jobs[0].phase).toBe('P2');
  });

  it('requires plan name to match key', () => {
    const document: JobPlanDocument = {
      dialect: 'python',
      id: '9',
      name: 'OTHER',
      env: [],
      branches: [{
        branchName: 'master',
        jobs: [{ name: 'Job A', phase: 'P2', env: [{ key: 'NV_QA_TAGS', value: 'demo' }] }],
      }],
    };
    expect(() => validateJobPlanDocument('QAFM-HDFE', document)).toThrow(/must match the plan key/);
  });

  it('rejects an empty env value and a repeated env key', () => {
    const document: JobPlanDocument = {
      dialect: 'python',
      id: '5',
      name: 'DEMO-QAX',
      env: [{ key: 'NV_QA_BUILD_NAME', value: 'qa' }],
      branches: [{
        branchName: 'master',
        jobs: [{
          name: 'Sorting Operator',
          phase: 'P2',
          env: [{ key: 'NV_QA_TAGS', value: '' }],
        }],
      }],
    };
    expect(() => validateJobPlanDocument('DEMO-QAX', document)).toThrow(/needs NV_QA_TAGS/);

    document.branches[0].jobs[0].env = [
      { key: 'NV_QA_TAGS', value: 'api' },
      { key: 'NV_QA_TAGS', value: 'web' },
    ];
    expect(() => validateJobPlanDocument('DEMO-QAX', document)).toThrow(/duplicate key NV_QA_TAGS/);
  });

  it('rejects duplicate job names within a branch', () => {
    expect(() => parseJobPlanYaml(`id: 1
name: DEMO
env: []
branches:
  - branch_name: master
    job_configs:
      - name: Same Job
        phase: P2
        env:
          - NV_QA_TAGS: demo
      - name: Same Job
        phase: P2
        env:
          - NV_QA_TAGS: demo`, 'DEMO')).toThrow(/Duplicate job name/);
  });

  it('writes the Testsaurus plan marker and strips it on import', () => {
    const document = parseJobPlanYaml(QAFM_HDFE_FIXTURE, 'QAFM-HDFE');
    const yaml = serializeJobPlanYaml('QAFM-HDFE', document);
    expect(yaml).toContain('NV_QA_TESTSAURUS_PLAN: "1"');
    expect(parseJobPlanYaml(yaml, 'QAFM-HDFE').env.map((entry) => entry.key)).not.toContain('NV_QA_TESTSAURUS_PLAN');
  });

  it('requires NV_QA_TAGS on every job', () => {
    const document: JobPlanDocument = {
      dialect: 'python',
      id: '4',
      name: 'DEMO-QAX',
      env: [{ key: 'NV_QA_PROJECT_ID', value: '4' }],
      branches: [{
        branchName: 'master',
        jobs: [{
          name: 'Order Create API',
          phase: 'P0',
          env: [{ key: 'NV_SYSTEM_ID', value: 'sg' }],
        }],
      }],
    };
    expect(() => validateJobPlanDocument('DEMO-QAX', document)).toThrow(/needs NV_QA_TAGS/);
  });

  it('keeps legacy and ref-id NV_QA_TAGS expressions as env', () => {
    const source = `id: 4
name: DEMO-QAX
env: []
branches:
  - branch_name: master
    job_configs:
      - name: Assigned
        phase: P2
        env:
          - NV_QA_TAGS: POC-1 or POC-2
      - name: Legacy
        phase: P2
        env:
          - NV_QA_TAGS: oc and POC-1
`;
    const imported = importJobPlanYaml(source);
    expect(imported.document.branches[0].jobs[0].env).toContainEqual({ key: 'NV_QA_TAGS', value: 'POC-1 or POC-2' });
    expect(imported.document.branches[0].jobs[1].env).toContainEqual({ key: 'NV_QA_TAGS', value: 'oc and POC-1' });
    const yaml = serializeJobPlanYaml('DEMO-QAX', imported.document);
    expect(yaml).toContain('POC-1 or POC-2');
    expect(yaml).toContain('oc and POC-1');
  });

  it('keeps a 62-job plan inside the dispatch budget', () => {
    const document: JobPlanDocument = {
      dialect: 'python',
      id: '4',
      name: 'QALM-RDLP2E',
      env: [
        { key: 'NV_QA_BUILD_NAME', value: 'qa' },
        { key: 'NV_QA_PROJECT_ID', value: '4' },
        { key: 'NV_QA_PARALLEL', value: '1' },
        { key: 'NV_QA_PRIORITY', value: 'P0 or P1' },
        { key: 'NV_QA_AUTOMATION_MODE', value: 'mobile' },
      ],
      branches: [{
        branchName: 'master',
        jobs: Array.from({ length: 62 }, (_, index) => ({
          name: `Route job ${index + 1} pickup and delivery window`,
          phase: 'P2',
          queue: index % 2 === 0 ? 'Stage 1' : 'Stage 2',
          env: [
            { key: 'NV_QA_TEST_DATA', value: `qa-config-${index + 1}` },
            { key: 'NV_QA_TAGS', value: `POC-${index + 1} or POC-${index + 100}` },
            { key: 'NV_SYSTEM_ID', value: 'sg' },
            { key: 'MYSQL_ENV', value: 'qa' },
          ],
        })),
      }],
    };
    const yaml = serializeJobPlanYaml('QALM-RDLP2E', document);
    expect(yaml.length).toBeLessThanOrEqual(50_000);
    expect(yaml.length + 8_000).toBeLessThan(GITHUB_DISPATCH_INPUTS_MAX_CHARS);
    expect(yaml).toContain('NV_QA_PROJECT_ID: "4"');
  });
});
