// Opens the test pages in a real browser with the clock inside.
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../src/browser.js';
import { clockScript } from '../../src/clock/script.js';
import { makeCountingVideo } from './make-video.js';
import { serve } from './serve.js';

const PAGES = fileURLToPath(new URL('../pages', import.meta.url));

export async function openLab() {
  const folder = await mkdtemp(join(tmpdir(), 'page-recorder-test-'));
  await cp(PAGES, folder, { recursive: true });
  makeCountingVideo(join(folder, 'counting.webm'), 3);
  makeCountingVideo(join(folder, 'short.webm'), 1);
  const server = await serve(folder);
  const browser = await launchBrowser();

  return {
    folder,
    url: server.url,
    /** Writes one more page into the test folder. */
    write: (name, html) => writeFile(join(folder, name), `<!doctype html>${html}`),
    /** Opens one test page and hands back the page and a way to move its clock. */
    async open(name, options) {
      const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
      await page.addInitScript(clockScript(options));
      await page.goto(`${server.url}/${name}`);
      await page.evaluate(() => window.__pageClock.ready());
      return {
        page,
        at: ms => page.evaluate(t => window.__pageClock.moveTo(t), ms),
      };
    },
    async close() {
      await browser.close();
      server.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
