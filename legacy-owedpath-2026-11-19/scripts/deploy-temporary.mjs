import { spawn } from 'node:child_process';
import { isolatedEnvironment, stageWorker } from './isolated-worker.mjs';

const runtime = await stageWorker('temporary-deployment');
const args = '--yes wrangler@4.102.0 deploy --temporary --name owedpath --compatibility-date 2026-06-24 --assets dist';
console.log('Deploying only the staged Worker and dist/ browser files from a clean profile.');
console.log('Cloudflare credentials are cleared; the temporary preview must be claimed within 60 minutes.');
const command = process.platform === 'win32' ? 'cmd.exe' : 'npx';
const commandArgs = process.platform === 'win32' ? ['/d', '/s', '/c', `npx.cmd ${args}`] : args.split(' ');
const child = spawn(command, commandArgs, {
  cwd: runtime.stage,
  env: isolatedEnvironment(runtime),
  stdio: 'inherit',
});
child.on('error', (error) => { console.error(`Temporary deployment did not start: ${error.message}`); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
