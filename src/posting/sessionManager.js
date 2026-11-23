// src/posting/sessionManager.js
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync } from 'node:fs';

const projectRoot = path.resolve(fileURLToPath(import.meta.url), '../../../');
const baseSessionsDir = path.resolve(projectRoot, '.work', 'sessions');

export class SessionManager {
  /**
   * Returns the persistent user data directory path for a tenant, platform, and optional handle.
   */
  static getSessionDir(tenantId = 'default', platform = 'instagram', handle = '') {
    const safeTenant = String(tenantId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const safePlatform = String(platform).replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeHandle = handle ? String(handle).replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '_') : '';

    const sessionDir = safeHandle
      ? path.join(baseSessionsDir, safeTenant, safePlatform, safeHandle)
      : path.join(baseSessionsDir, safeTenant, safePlatform);

    if (!existsSync(sessionDir)) {
      mkdirSync(sessionDir, { recursive: true });
    }
    return sessionDir;
  }

  /**
   * Checks if an existing session profile has cookies/storage data.
   */
  static hasExistingSession(tenantId = 'default', platform = 'instagram', handle = '') {
    const sessionDir = this.getSessionDir(tenantId, platform, handle);
    const defaultProfile = path.join(sessionDir, 'Default');
    return existsSync(defaultProfile);
  }

  /**
   * Connects an Instagram handle using Playwright by opening an interactive browser
   * where the user logs into that specific handle.
   */
  static async connectInstagram({ handle, tenantId = 'default', simulation = false }) {
    const cleanHandle = String(handle || '').trim().replace(/^@/, '');
    if (!cleanHandle) {
      throw new Error('Please provide an Instagram handle to connect.');
    }

    const sessionDir = this.getSessionDir(tenantId, 'instagram', cleanHandle);

    if (simulation || process.env.PLAYWRIGHT_SIMULATION === 'true') {
      console.log(`[Playwright:Instagram] Simulating connection for handle @${cleanHandle}`);
      return {
        success: true,
        handle: `@${cleanHandle}`,
        platform: 'instagram',
        sessionDir,
        connectedAt: new Date().toISOString(),
        simulated: true,
      };
    }

    const { chromium } = await import('playwright');
    console.log(`[Playwright:Instagram] Launching browser session for handle @${cleanHandle} in: ${sessionDir}`);

    const context = await chromium.launchPersistentContext(sessionDir, {
      headless: false,
      viewport: { width: 1280, height: 850 },
      args: ['--disable-blink-features=AutomationControlled'],
    });

    const page = context.pages()[0] || (await context.newPage());
    await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded' });

    return {
      success: true,
      handle: `@${cleanHandle}`,
      platform: 'instagram',
      sessionDir,
      connectedAt: new Date().toISOString(),
      context,
      page,
    };
  }

  /**
   * Verifies if an Instagram session has valid logged-in state.
   */
  static async verifyInstagramSession({ handle, tenantId = 'default' }) {
    const cleanHandle = String(handle || '').trim().replace(/^@/, '');
    const sessionDir = this.getSessionDir(tenantId, 'instagram', cleanHandle);

    if (process.env.PLAYWRIGHT_SIMULATION === 'true') {
      return { loggedIn: true, handle: `@${cleanHandle}` };
    }

    try {
      const { chromium } = await import('playwright');
      const context = await chromium.launchPersistentContext(sessionDir, {
        headless: true,
        viewport: { width: 1280, height: 800 },
      });

      const cookies = await context.cookies('https://www.instagram.com');
      const hasSessionId = cookies.some((c) => c.name === 'sessionid' && c.value);
      await context.close();

      return {
        loggedIn: hasSessionId,
        handle: `@${cleanHandle}`,
        hasCookies: cookies.length > 0,
      };
    } catch (err) {
      return { loggedIn: false, error: err.message, handle: `@${cleanHandle}` };
    }
  }

  /**
   * Launches Playwright in headed mode so the user can log into their platform account.
   */
  static async openInteractiveLogin(platform = 'x', tenantId = 'default', handle = '') {
    const { chromium } = await import('playwright');
    const { getPlatformMeta } = await import('./platforms.js');
    const meta = getPlatformMeta(platform);
    const sessionDir = this.getSessionDir(tenantId, platform, handle);

    console.log(`[Playwright] Opening interactive login session for ${meta.name} (${handle || 'default'}) in: ${sessionDir}`);
    const context = await chromium.launchPersistentContext(sessionDir, {
      headless: false,
      viewport: { width: 1280, height: 800 },
      args: ['--disable-blink-features=AutomationControlled'],
    });

    const page = context.pages()[0] || (await context.newPage());
    await page.goto(meta.composeUrl, { waitUntil: 'domcontentloaded' });
    return { context, page };
  }
}
