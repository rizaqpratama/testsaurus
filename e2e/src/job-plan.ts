import { expect } from '@playwright/test';
import { parse } from 'yaml';

type EnvEntries = Array<Record<string, string>>;
export type ParsedPlanJob = { name: string; phase: string; env: Record<string, string>; refs: string[] };
export type ParsedPlan = { name: string; branch: string; env: Record<string, string>; phaseOrder: string[]; jobs: ParsedPlanJob[] };

const envRecord = (entries: EnvEntries = []) => Object.fromEntries(entries.flatMap(entry => Object.entries(entry).map(([key, value]) => [key, String(value)])));

/** Parse the `testsaurusJobConfig` YAML Testsaurus sends to GitHub into plain data. */
export function parseJobPlan(yamlText: string): ParsedPlan {
  const doc = parse(yamlText) as { name: string; env: EnvEntries; branches: Array<{ branch_name: string; job_configs: Array<{ name: string; phase: string; env: EnvEntries }> }> };
  expect(doc.branches, 'the plan targets exactly one branch').toHaveLength(1);
  const [branch] = doc.branches;
  const env = envRecord(doc.env);
  return {
    name: doc.name,
    branch: branch.branch_name,
    env,
    phaseOrder: JSON.parse(env.NV_QA_TESTSAURUS_PHASE_ORDER ?? '[]') as string[],
    jobs: branch.job_configs.map(job => {
      const jobEnv = envRecord(job.env);
      return { name: job.name, phase: job.phase, env: jobEnv, refs: (jobEnv.NV_QA_TESTSAURUS_REFS ?? '').split(',').filter(Boolean) };
    }),
  };
}

