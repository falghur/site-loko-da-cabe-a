import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';

const { chromium } = createRequire('/opt/browser/package.json')('playwright-core');
const origin = 'http://127.0.0.1:4322';
const screenshotDir = process.env.MARTIAL_ARTS_SCREENSHOT_DIR;
const app = spawn(process.execPath, ['dist/server/entry.mjs'], {
  cwd: '/workspace/apps/martial-arts-web',
  env: { ...process.env, MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: '', MARTIAL_ARTS_PUBLIC_ORIGIN: '', HOST: '127.0.0.1', PORT: '4322', NODE_ENV: 'test' },
  stdio: 'ignore',
});
try {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await fetch(origin).catch(() => null))?.ok) { ready = true; break; }
    if (app.exitCode !== null) throw new Error('Servidor Astro encerrou antes da prontidão.');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, 'Servidor Astro não iniciou.');
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const routes = [
      ['inicio', '/'], ['sobre', '/sobre/'], ['modalidades', '/modalidades/'],
      ['professores', '/professores/'], ['horarios', '/horarios/'], ['galeria', '/galeria/'], ['contato', '/contato/'],
    ];
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [name, path] of routes) {
        const response = await page.goto(origin + path, { waitUntil: 'networkidle' });
        assert.equal(response?.status(), 200, `${path} ${width}px`);
        assert.match(await page.locator('meta[name="robots"]').getAttribute('content') ?? '', /noindex\s*,\s*nofollow/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${path} has horizontal overflow at ${width}px`);
        assert.equal(await page.locator('main h1').count(), 1, `${path} needs one main heading`);
        assert.match(await page.locator('body').innerText(), /configur|conteúdo/i, `${path} displays the controlled unconfigured state`);
        if (screenshotDir && ['inicio', 'horarios', 'contato'].includes(name)) {
          await writeFile(`${screenshotDir}/${name}-${width}.png`, await page.screenshot({ fullPage: true, animations: 'disabled' }));
        }
      }
    }
    await page.goto(`${origin}/modalidades/`);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement && document.activeElement.tagName !== 'BODY'), true, 'keyboard focus is visible in document order');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  console.log('Chromium público Martial Arts: 28 páginas/larguras, noindex, estado sem organização, overflow e foco verificados.');
} finally {
  if (app.exitCode === null && app.signalCode === null) {
    app.kill('SIGTERM');
    await new Promise(resolve => app.once('exit', resolve));
  }
}
