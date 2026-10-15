import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The previous proposal is seeded only after the backend accepts fresh triage. */
export async function seedPreviousProposal({
  run,
  candidate,
  jobRoot,
  previousPatch,
  triageAccepted,
}) {
  if (!triageAccepted)
    throw new Error(
      'Fresh triage must authorize repair before seeding a proposal',
    );
  if (!previousPatch) return;
  const patchFile = join(jobRoot, 'previous.patch');
  await writeFile(patchFile, previousPatch, { mode: 0o600 });
  const applied = await run('git', ['apply', '--no-index', patchFile], {
    cwd: candidate,
  });
  if (applied.exitCode !== 0)
    throw new Error(
      'The previous proposal no longer applies to its original baseline',
    );
}
