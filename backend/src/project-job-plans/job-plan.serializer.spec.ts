import { BadRequestException } from '@nestjs/common';
import {
  importJobPlanYaml,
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

  it('round-trips a DEMO-QAX plan and keeps a job mode override', () => {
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
          - NV_QA_AUTOMATION_MODE: web
          - NV_SYSTEM_ID: sg
`;
    const imported = importJobPlanYaml(source);
    expect(imported.key).toBe('DEMO-QAX');
    expect(imported.document.id).toBe('5');
    expect(imported.document.env.find((entry) => entry.key === 'NV_QA_PROJECT_ID')?.value).toBe('5');
    expect(imported.document.branches[0].jobs[1].env.find((entry) => entry.key === 'NV_QA_AUTOMATION_MODE')?.value).toBe('web');

    const yaml = serializeJobPlanYaml('DEMO-QAX', imported.document);
    expect(yaml).toContain('id: 5');
    expect(yaml).toContain('name: DEMO-QAX');
    expect(yaml).not.toContain('project_id');
    expect(importJobPlanYaml(yaml).document).toEqual(imported.document);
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

  it('rejects duplicate job names within a branch', () => {
    expect(() => parseJobPlanYaml(`id: 1
name: DEMO
env: []
branches:
  - branch_name: master
    job_configs:
      - name: Same Job
        phase: P2
        env: []
      - name: Same Job
        phase: P2
        env: []`, 'DEMO')).toThrow(/Duplicate job name/);
  });
});
