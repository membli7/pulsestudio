import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

test('served browser: signup, drafts, ideas, reminders, account shortcuts and sign-out', { timeout: 90000 }, async () => {
  const server = spawn(process.execPath, ['scripts/start-local-server.mjs'], { env: { ...process.env, POPPY_PORT: '18787', POPPY_TEST_MEMORY_DB: '1' }, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  let browser;
  try {
    await new Promise((resolve,reject)=>{server.stdout.on('data',d=>{if(d.toString().includes('running locally'))resolve()});server.on('error',reject);server.on('exit',code=>reject(new Error(`Server exited ${code}`)))});
    browser = await chromium.launch({headless:true});
    const page = await browser.newPage({viewport:{width:1440,height:1000}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:18787');
    await page.getByRole('heading',{name:'Welcome back'}).waitFor();
    await mkdir('.work/review',{recursive:true});
    await page.screenshot({path:'.work/review/login.png',fullPage:true});
    await page.getByRole('button',{name:'New here? Create an account'}).click();
    await page.getByLabel('Email',{exact:true}).fill('browser@example.test');
    await page.getByLabel('Password',{exact:true}).fill('browser test password');
    await page.getByRole('button',{name:'Create account',exact:true}).click();
    await page.getByRole('button',{name:'New post',exact:true}).first().waitFor();
    await page.getByRole('button',{name:'New post',exact:true}).first().click();
    await page.locator('textarea').first().fill('Browser verified draft');
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await page.getByRole('heading',{name:'Calendar & drafts'}).waitFor();
    assert.equal(await page.locator('.schedule-card').count(),1);
    await page.reload();
    await page.locator('#nav-calendar').click();
    assert.equal(await page.locator('.schedule-card').count(),1);
    await page.getByRole('button',{name:'Edit',exact:true}).click();
    await page.locator('textarea').first().fill('Updated browser draft');
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await page.getByRole('heading',{name:'Calendar & drafts'}).waitFor();
    await page.locator('.schedule-card').getByText('Updated browser draft',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Edit',exact:true}).click();
    await page.locator('#publish-mode').selectOption('scheduled');
    await page.getByRole('button',{name:'Save reminder'}).click();
    await page.getByRole('button',{name:'Scheduled',exact:true}).click();
    assert.equal(await page.locator('.schedule-card').count(),1);
    await page.getByRole('button',{name:'Drafts',exact:true}).click();
    assert.equal(await page.locator('.schedule-card').count(),0);
    await page.locator('#nav-settings').click();
    await page.getByRole('button',{name:'Add account',exact:true}).last().click();
    await page.getByLabel('Account label or handle').fill('@browser-test');
    await page.getByRole('dialog').getByRole('button',{name:'Add account',exact:true}).click();
    await page.getByRole('heading',{name:'@browser-test'}).waitFor();
    // Verify the confirmation UI contract without opening a real social account.
    let confirmCalls = 0;
    let prepareCalls = 0;
    await page.route('**/api/default/channels/*/browser/*', async route => {
      const action = route.request().url().split('/').at(-1);
      const input = route.request().method() === 'POST' ? route.request().postDataJSON() : {};
      if (action === 'prepare') prepareCalls++;
      if (action === 'confirm') {
        assert.equal(input.confirmed, true);
        assert.equal(input.reviewId, 'synthetic-review');
        confirmCalls++;
      }
      await route.fulfill({ json: action === 'prepare'
        ? { status: 'prepared', message: 'Review in the browser.', review: { id: 'synthetic-review', text: input.text, account: '@browser-test', expiresAt: Date.now() + (prepareCalls === 1 ? -1000 : 300000) } }
        : { status: action === 'confirm' ? 'verified' : action === 'close' ? 'closed' : 'manual_action', message: action === 'confirm' ? 'Synthetic platform confirmed.' : 'Open browser.' } });
    });
    await page.getByRole('button',{name:'New post',exact:true}).first().click();
    await page.locator('#post-platform').selectOption('instagram');
    await page.locator('textarea').first().fill('Prepared from the composer');
    await page.getByRole('button',{name:'Prepare caption in browser',exact:true}).click();
    await page.getByText('Approval expired. Prepare the caption again to review a new approval.').waitFor();
    await page.getByRole('button',{name:'Prepare caption in browser',exact:true}).click();
    const confirmButton = page.getByRole('button',{name:'Confirm and submit once',exact:true});
    await confirmButton.waitFor();
    assert.equal(await confirmButton.isDisabled(),true);
    await page.getByRole('checkbox').check();
    await page.locator('textarea').first().fill('Changed caption');
    await page.locator('textarea').first().fill('Prepared from the composer');
    assert.equal(await page.getByRole('checkbox').isChecked(), false);
    await page.getByRole('checkbox').check();
    await confirmButton.click();
    await page.getByText('Synthetic platform confirmed.',{exact:true}).waitFor();
    assert.equal(confirmCalls,1);
    await page.unroute('**/api/default/channels/*/browser/*');
    await page.locator('#nav-inbox').click();
    await page.getByRole('heading',{name:'Open an inbox'}).waitFor();
    await page.locator('#nav-ideas').click();
    await page.locator('#idea-title').fill('Browser idea');
    await page.locator('#idea-text').fill('A useful campaign idea');
    await page.getByRole('button',{name:'Save idea',exact:true}).click();
    await page.getByRole('heading',{name:'Browser idea',exact:true}).waitFor();
    await page.locator('#nav-editor').click();
    await page.locator('canvas').first().waitFor();
    await page.getByRole('button',{name:'Filerobot',exact:true}).click();
    await page.locator('.filerobot-container canvas').first().waitFor();
    await page.getByTitle('Exit Filerobot, go back to Format tools').click();
    await page.locator('#nav-analytics').click();
    await page.getByText('Publication tracking',{exact:true}).waitFor();
    await page.locator('#nav-dashboard').click();
    await page.getByRole('heading',{name:'Drafts & publishing reminders'}).waitFor();
    await page.screenshot({path:'.work/review/dashboard.png',fullPage:true});
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:'.work/review/mobile.png',fullPage:true});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false,'mobile overflow');
    await page.getByRole('button',{name:'Sign out',exact:true}).click();
    await page.getByRole('heading',{name:'Welcome back'}).waitFor();
    assert.deepEqual(errors,[]);
    // Exercise the extension's real popup logic with a browser API stub; never open real accounts.
    const popup = await browser.newPage();
    const html = await readFile('extension/popup.html','utf8');
    await popup.setContent(html.replace(/<script[^>]*><\/script>/g,''));
    await popup.evaluate(()=>{window.opened=[];window.chrome={storage:{local:{get:async()=>({selected:['X','WhatsApp']}),set:async value=>{window.saved=value}}},tabs:{create:async value=>{window.opened.push(value)}}}});
    const code=await readFile('extension/popup.js','utf8');
    await popup.evaluate(async code=>{await new (Object.getPrototypeOf(async function(){}).constructor)(code)()},code);
    await popup.getByRole('button',{name:'Open selected platforms'}).click();
    await popup.getByText('Opened 2 platform tabs.').waitFor();
    assert.deepEqual(await popup.evaluate(()=>opened.map(tab=>tab.url)),['https://x.com/','https://web.whatsapp.com/']);
  } finally { await browser?.close();server.kill(); }
});
