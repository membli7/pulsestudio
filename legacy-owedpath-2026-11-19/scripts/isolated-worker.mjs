import { cp, copyFile, mkdir, mkdtemp, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const taskWorkingRoot = path.resolve(projectRoot, '..', '..', '.work', 'poppy-rebuild-20261107', 'isolated-runtimes');

export async function stageWorker(label = 'owedpath') {
  const stageParent = path.join(taskWorkingRoot, label);
  await mkdir(stageParent, { recursive: true });
  const stage = await mkdtemp(path.join(stageParent, 'run-'));
  const configSource = path.join(projectRoot, 'wrangler.jsonc');
  const workerSource = path.join(projectRoot, 'worker');
  const assetsSource = path.join(projectRoot, 'dist');
  const assetsStat = await stat(assetsSource).catch(() => null);
  if (!assetsStat?.isDirectory()) throw new Error('Production assets are missing. Run `npm run build` before starting or deploying the Worker.');
  await Promise.all([
    copyFile(configSource, path.join(stage, 'wrangler.jsonc')),
    cp(workerSource, path.join(stage, 'worker'), { recursive: true }),
    cp(assetsSource, path.join(stage, 'dist'), { recursive: true }),
  ]);

  const profile = path.join(stage, 'profile');
  const appData = path.join(profile, 'AppData', 'Roaming');
  const localAppData = path.join(profile, 'AppData', 'Local');
  const npmCache = path.join(localAppData, 'npm-cache');
  await Promise.all([
    mkdir(appData, { recursive: true }),
    mkdir(path.join(localAppData, 'config'), { recursive: true }),
    mkdir(npmCache, { recursive: true }),
    writeFile(path.join(stage, 'isolated.npmrc'), 'registry=https://registry.npmjs.org/\naudit=false\nfund=false\n', 'utf8'),
  ]);
  return { stage, profile, npmCache, appData, localAppData };
}

export function isolatedEnvironment(runtime) {
  const profile = runtime.profile;
  return {
    ...process.env,
    USERPROFILE: profile,
    HOME: profile,
    APPDATA: runtime.appData,
    LOCALAPPDATA: runtime.localAppData,
    XDG_CONFIG_HOME: path.join(profile, 'AppData', 'Local', 'config'),
    npm_config_cache: runtime.npmCache,
    npm_config_registry: 'https://registry.npmjs.org/',
    npm_config_userconfig: path.join(runtime.stage, 'isolated.npmrc'),
    CLOUDFLARE_API_TOKEN: '',
    CLOUDFLARE_ACCOUNT_ID: '',
    CLOUDFLARE_API_KEY: '',
    CLOUDFLARE_EMAIL: '',
    CF_API_TOKEN: '',
    NPM_TOKEN: '',
    NODE_AUTH_TOKEN: '',
    WRANGLER_SEND_METRICS: 'false',
    NO_UPDATE_CHECK: '1',
  };
}

export function wranglerCli() {
  return path.join(projectRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
}
