import { spawn } from 'node:child_process';
import { projectRoot, wranglerCli } from './isolated-worker.mjs';

const port = process.env.OWEDPATH_PORT || '8787';
const host = process.env.OWEDPATH_HOST || '127.0.0.1';
const localEnv = {
  ...process.env,
  WRANGLER_SEND_METRICS: 'false',
  NO_UPDATE_CHECK: '1',
  CLOUDFLARE_API_TOKEN: '',
  CLOUDFLARE_ACCOUNT_ID: '',
  CLOUDFLARE_API_KEY: '',
  CLOUDFLARE_EMAIL: '',
  CF_API_TOKEN: '',
};
const child = spawn(process.execPath, [wranglerCli(), 'dev', '--local', '--ip', host, '--port', port], {
  cwd: projectRoot,
  env: localEnv,
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { if (child.exitCode === null) child.kill(signal); });
}
child.on('error', (error) => { console.error(`Could not start the local Worker: ${error.message}`); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
