import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProjectJobPlanDto } from './job-plan.dto';

describe('JobPlanDocumentDto', () => {
  it('preserves job routingGroups through class-transformer', async () => {
    const body = plainToInstance(UpdateProjectJobPlanDto, {
      document: {
        id: '4',
        name: 'TESTSAURUS-PLAN-POC',
        env: [{ key: 'NV_QA_PROJECT_ID', value: '4' }],
        branches: [{
          branchName: 'master',
          automationMode: 'api',
          jobs: [{
            name: 'Phase4 P0 API smoke',
            phase: 'P0',
            routingGroups: [[10], [11]],
            env: [{ key: 'NV_SYSTEM_ID', value: 'sg' }],
          }],
        }],
      },
    });

    const errors = await validate(body);
    expect(errors).toEqual([]);
    expect(body.document?.branches[0].jobs[0].routingGroups).toEqual([[10], [11]]);
  });

  it('rejects jobs without routingGroups', async () => {
    const body = plainToInstance(UpdateProjectJobPlanDto, {
      document: {
        id: '4',
        name: 'TESTSAURUS-PLAN-POC',
        env: [{ key: 'NV_QA_PROJECT_ID', value: '4' }],
        branches: [{
          branchName: 'master',
          automationMode: 'api',
          jobs: [{
            name: 'Phase4 P0 API smoke',
            phase: 'P0',
            env: [{ key: 'NV_SYSTEM_ID', value: 'sg' }],
          }],
        }],
      },
    });

    const errors = await validate(body);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ property: 'document' }),
      ]),
    );
  });
});
