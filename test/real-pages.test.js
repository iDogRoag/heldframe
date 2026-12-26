// Things that real websites do and that once broke a recording.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { record } from '../src/index.js';
import { openLab } from './helpers/lab.js';

let lab;
before(async () => { lab = await openLab(); });
after(() => lab.close());

let pages = 0;
/** Opens a page made of this HTML. */
const open = async html => {
  pages += 1;
  await lab.write(`page-${pages}.html`, html);
  return lab.open(`page-${pages}.html`);
};
const film = async (html, more) => {
  pages += 1;
  await lab.write(`page-${pages}.html`, html);
  const output = join(lab.folder, `page-${pages}.mp4`);
  return record({ url: `${lab.url}/page-${pages}.html`, output, width: 200, height: 100, seconds: 1, fps: 10, ...more });
};
/** The same server under another name, which is another website for the browser. */
const elsewhere = () => lab.url.replace('127.0.0.1', 'localhost');

describe('a recording does not hang', { timeout: 40_000 }, () => {
  test('on a hidden frame from another website', { timeout: 12_000 }, async () => {
    const { pictures } = await film(`<iframe style="display:none" src="${elsewhere()}/film.html"></iframe>`);
    assert.equal(pictures, 10);
  });

  test('on a frame that never loads because nobody scrolls to it', { timeout: 12_000 }, async () => {
    const { pictures } = await film('<div style="height:9000px"></div><iframe loading="lazy" src="film.html"></iframe>');
    assert.equal(pictures, 10);
  });

  test('on a page that goes to another address: it says so', { timeout: 12_000 }, async () => {
    const output = join(lab.folder, 'gone.mp4');
    await assert.rejects(film('<script>setTimeout(() => { location.href = "film.html"; }, 300)</script>', { output }), /another address/);
    assert.equal(existsSync(output), false);
    assert.equal(existsSync(`${output}.part`), false);
  });

  test('on a loop that waits zero milliseconds each time', { timeout: 8_000 }, async () => {
    const { page, at } = await open(`<script>
      window.rounds = 0;
      (async () => { for (;;) { await new Promise(r => setTimeout(r, 0)); rounds += 1; } })();
    </script>`);
    await at(400);
    const rounds = await page.evaluate(() => window.rounds);
    assert.ok(rounds > 80 && rounds < 130, `went round ${rounds} times`);
  });

  test('on a live picture, such as a camera', { timeout: 8_000 }, async () => {
    const { page, at } = await open(`<canvas id="c" width="64" height="64"></canvas><video id="live" autoplay muted></video><script>
      c.getContext('2d').fillRect(0, 0, 64, 64);
      live.srcObject = c.captureStream(10);
    </script>`);
    await at(500);
    assert.equal(await page.evaluate(() => live.srcObject.active), true);
  });
});

describe('a video', () => {
  test('starts from its beginning when it gets another file', async () => {
    for (const change of ['v.src = "short.webm"', 'v.setAttribute("src", "short.webm")']) {
      const { page, at } = await open(`<video id="v" src="counting.webm" autoplay muted></video><script>
        window.log = [];
        v.addEventListener('ended', () => log.push(performance.now()));
        setTimeout(() => { ${change}; v.play(); }, 2000);
      </script>`);
      for (let t = 0; t <= 4000; t += 100) await at(t);
      const log = await page.evaluate(() => window.log);
      assert.equal(log.length, 1, `${change}: ended at ${log}`);
      assert.ok(log[0] >= 3000 && log[0] <= 3150, `${change}: ended at ${log}`);
    }
  });

  test('stays still when the page stops it before it starts by itself', async () => {
    const { page, at } = await open('<video id="v" src="counting.webm" autoplay muted></video><script>v.pause()</script>');
    await at(1000);
    assert.deepEqual(await page.evaluate(() => [v.paused, v.currentTime]), [true, 0]);
  });

  test('says it has ended when it tells the page so', async () => {
    const { page, at } = await open(`<video id="v" src="short.webm" autoplay muted></video><script>
      v.addEventListener('ended', () => { window.seen = [v.ended, v.currentTime]; });
    </script>`);
    await at(500);
    assert.equal(await page.evaluate(() => v.ended), false);
    await at(1200);
    assert.deepEqual(await page.evaluate(() => window.seen), [true, 1]);
  });
});

describe('a script animation', () => {
  const box = '<div id="box" style="width:20px;height:20px"></div>';
  const slide = 'box.animate([{ transform: "translateX(0)" }, { transform: "translateX(100px)" }], { duration: 1000, fill: "both" })';
  const shift = page => page.evaluate(() => Math.round(new DOMMatrix(getComputedStyle(box).transform).m41));

  test('starts over after cancel and play', async () => {
    const { page, at } = await open(`${box}<script>const a = ${slide}; setTimeout(() => { a.cancel(); a.play(); }, 600)</script>`);
    await at(700);
    assert.equal(await shift(page), 10);
  });

  test('goes on from the place the page gives it after its end', async () => {
    const { page, at } = await open(`${box}<script>const a = ${slide}; setTimeout(() => { a.currentTime = 500; }, 1500)</script>`);
    await at(1400);
    assert.equal(await shift(page), 100);
    await at(1600);
    assert.equal(await shift(page), 60);
  });

  test('obeys a start time', async () => {
    const { page, at } = await open(`${box}<script>
      setTimeout(() => { const a = ${slide}; a.startTime = document.timeline.currentTime - 500; window.back = a.startTime; }, 1000);
    </script>`);
    await at(1100);
    assert.equal(await shift(page), 60);
    assert.equal(await page.evaluate(() => window.back), 500);
  });
});

test('a date knows that Date made it', async () => {
  const { page } = await open('');
  assert.deepEqual(await page.evaluate(() => [new Date().constructor === Date, Date.prototype.constructor === Date]), [true, true]);
});
