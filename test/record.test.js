import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';
import { promisify } from 'node:util';
import { record } from '../src/index.js';
import { openLab } from './helpers/lab.js';

const run = promisify(execFile);
const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url));

let lab;
before(async () => { lab = await openLab(); });
after(() => lab.close());

const facts = file => JSON.parse(execFileSync('ffprobe', [
  '-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file,
], { encoding: 'utf8' })).streams[0];

/** One picture of a film as raw pixels, three bytes each. */
const pixels = (file, number) => execFileSync('ffmpeg', [
  '-v', 'error', '-i', file, '-vf', `select=eq(n\\,${number})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
], { maxBuffer: 1e8 });

/** How many pixels of the top row are red. The bar in film.html grows 400 pixels in a second. */
const redWidth = (picture, width) => {
  let red = 0;
  for (let x = 0; x < width; x += 1) if (picture[x * 3 + 1] < 128) red += 1;
  return red;
};

describe('record', () => {
  test('makes a film whose pictures show the right moments', async () => {
    const output = join(lab.folder, 'bar.mp4');
    const seen = [];
    const result = await record({
      url: `${lab.url}/film.html`, output, width: 400, height: 200, seconds: 1.2, fps: 25,
      beforePicture: ({ number, count, time }) => { seen.push([number, count, time]); },
    });
    assert.deepEqual(result, { output, pictures: 30, width: 400, height: 200 });
    assert.deepEqual([seen.length, seen[0], seen[29]], [30, [0, 30, 0], [29, 30, 1.16]]);

    const { width, height, nb_read_frames, r_frame_rate, pix_fmt } = facts(output);
    assert.deepEqual({ width, height, nb_read_frames, r_frame_rate, pix_fmt },
      { width: 400, height: 200, nb_read_frames: '30', r_frame_rate: '25/1', pix_fmt: 'yuv420p' });

    for (const [number, bar] of [[0, 0], [5, 80], [12, 192], [25, 400], [29, 400]]) {
      const red = redWidth(pixels(output, number), 400);
      assert.ok(Math.abs(red - bar) <= 2, `picture ${number}: bar is ${red}, not ${bar}`);
    }
  });

  test('keeps the colours of the page', async () => {
    const output = join(lab.folder, 'colour.mp4');
    await record({ url: `${lab.url}/film.html`, output, width: 400, height: 200, seconds: 0.1, fps: 10, skip: 2 });
    const [red, green, blue] = pixels(output, 0).subarray(3 * (400 * 50 + 200));
    for (const [got, wanted] of [[red, 0xd0], [green, 0x20], [blue, 0x20]]) {
      assert.ok(Math.abs(got - wanted) <= 6, `got ${red},${green},${blue}`);
    }
  });

  test('moves the clock of a frame inside the page too', async () => {
    const output = join(lab.folder, 'inside.mp4');
    await record({ url: `${lab.url}/frame-inside.html`, output, width: 400, height: 200, seconds: 0.6, fps: 10 });
    const red = redWidth(pixels(output, 5), 400);
    assert.ok(Math.abs(red - 200) <= 2, `bar is ${red}`);
  });

  test('lets you click in the middle of the film', async () => {
    const output = join(lab.folder, 'click.mp4');
    await record({
      url: `${lab.url}/click.html`, output, width: 400, height: 200, seconds: 1, fps: 10,
      beforePicture: ({ page, number }) => (number === 5 ? page.click('button') : undefined),
    });
    // The click comes after picture 4 (400 ms), so picture 9 is 500 ms into the transition.
    for (const [number, bar] of [[4, 0], [9, 200]]) {
      const red = redWidth(pixels(output, number), 400);
      assert.ok(Math.abs(red - bar) <= 2, `picture ${number}: bar is ${red}, not ${bar}`);
    }
  });

  test('says so when the page does not answer, and leaves no film', async () => {
    const output = join(lab.folder, 'missing.mp4');
    await assert.rejects(record({ url: `${lab.url}/missing.html`, output }), /404/);
    assert.equal(existsSync(output), false);
  });
});

describe('command line', () => {
  test('records a film', async () => {
    const output = join(lab.folder, 'cli.mp4');
    const { stdout } = await run(process.execPath, [CLI, `${lab.url}/film.html`, '--size', '200x100', '--scale', '2', '--seconds', '0.5', '--fps', '10', '-o', output]);
    assert.match(stdout, /cli\.mp4/);
    const { width, height, nb_read_frames } = facts(output);
    assert.deepEqual({ width, height, nb_read_frames }, { width: 400, height: 200, nb_read_frames: '5' });
  });

  test('explains itself', async () => {
    const { stdout } = await run(process.execPath, [CLI, '--help']);
    assert.match(stdout, /--seconds/);
  });

  test('gives one plain line for a mistake', async () => {
    await assert.rejects(run(process.execPath, [CLI, 'nowhere.html']), error => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /nowhere\.html/);
      assert.doesNotMatch(error.stderr, /\n\s+at /);
      return true;
    });
  });
});
