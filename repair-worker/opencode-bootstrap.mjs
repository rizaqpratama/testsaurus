import { mkdir, copyFile, symlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';

// Executed only inside bubblewrap. No key is written into config or argv.
const config = process.env.OPENCODE_CONFIG_DIR;
if (config !== '/tmp/repair-agent/config/opencode') throw new Error('Invalid managed OpenCode config directory');
await mkdir(config,{ recursive: true });
// opencode.json is a read-only file mount inside this writable scratch folder.
await copyFile('/app/package.json',`${config}/package.json`);
await copyFile('/app/package-lock.json',`${config}/package-lock.json`);
await symlink('/app/node_modules',`${config}/node_modules`);
const child=spawn(process.argv[2],process.argv.slice(3),{ stdio:'inherit',env:process.env });
for (const signal of ['SIGTERM','SIGINT']) process.on(signal,()=>child.kill(signal));
child.on('error',()=>process.exit(1));
child.on('exit',(code)=>process.exit(code ?? 1));
