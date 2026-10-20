import { chmod, cp, mkdtemp, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';

/** Outside the agent mount; preserves accepted earlier batches and evidence. */
export async function createWorkspaceCheckpoint(cwd, restoreOwnership) {
  const root=await mkdtemp(join(dirname(cwd),'.agent-checkpoint-'));
  await chmod(root,0o700);
  try { await cp(cwd,join(root,'candidate'),{recursive:true,dereference:false}); }
  catch(error) {await rm(root,{recursive:true,force:true});throw error;}
  return {
    baseline:join(root,'candidate'),
    async restore() {
      await rm(cwd,{recursive:true,force:true});
      await cp(join(root,'candidate'),cwd,{recursive:true,dereference:false});
      await restoreOwnership();
    },
    dispose:()=>rm(root,{recursive:true,force:true}),
  };
}
