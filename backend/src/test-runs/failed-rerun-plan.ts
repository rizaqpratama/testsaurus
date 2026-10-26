import { BadRequestException } from '@nestjs/common';
import { JobPlanDocument, JOB_PLAN_TESTSAURUS_REFS_KEY, resolveJobPlanBranch } from '@testsaurus/shared';

/** Filter frozen job ownership, never live tags. Base refs expand against frozen leaves. */
export function filterFailedRerunPlan(
  document: JobPlanDocument, branch: string, allRefs: string[], failedRefs: string[],
): JobPlanDocument {
  const source = resolveJobPlanBranch(document, branch);
  if (!source) throw new BadRequestException('Saved plan has no matching branch');
  const failed = new Set(failedRefs);
  const owners = new Map<string, number>();
  const jobs = source.jobs.flatMap((job) => {
    const tokens = job.env.find((entry) => entry.key === JOB_PLAN_TESTSAURUS_REFS_KEY)?.value.split(',').map((ref) => ref.trim()) ?? [];
    const refs = allRefs.filter((ref) => tokens.includes(ref) || (ref.includes('#') && tokens.includes(ref.replace(/#\d+$/, ''))));
    const selected = refs.filter((ref) => failed.has(ref));
    selected.forEach((ref) => owners.set(ref, (owners.get(ref) ?? 0) + 1));
    return selected.length ? [{ ...job, env: [
      ...job.env.filter((entry) => entry.key !== JOB_PLAN_TESTSAURUS_REFS_KEY),
      { key: JOB_PLAN_TESTSAURUS_REFS_KEY, value: selected.join(',') },
    ] }] : [];
  });
  if (!failed.size || failedRefs.some((ref) => owners.get(ref) !== 1)) {
    throw new BadRequestException('Every failed scenario must have exactly one saved job assignment. Start a new build.');
  }
  return { ...document, env: [
    ...document.env.filter((entry) => entry.key !== 'NV_QA_TESTSAURUS_PHASE_ORDER'),
    { key: 'NV_QA_TESTSAURUS_PHASE_ORDER', value: JSON.stringify([...new Set(jobs.map((job) => job.phase))]) },
  ], branches: [{ ...source, jobs }] };
}
