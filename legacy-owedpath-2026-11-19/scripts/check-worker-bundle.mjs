import { spawn } from 'node:child_process';
import path from 'node:path';
import { isolatedEnvironment, stageWorker, wranglerCli } from './isolated-worker.mjs';

const runtime = await stageWorker('worker-bundle-check');
const output = path.join(runtime.stage, 'bundle-output');
const child = spawn(process.execPath, [wranglerCli(), 'deploy', '--dry-run', '--outdir', output, '--assets', 'dist'], {
  cwd: runtime.stage,
  env: isolatedEnvironment(runtime),
  stdio: 'inherit',
});
child.on('error', (error) => { console.error(`Worker bundle check did not start: ${error.message}`); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
