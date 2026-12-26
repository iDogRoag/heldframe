import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, test } from 'node:test';
import { checkOptions, readArguments } from '../src/options.js';

const url = 'https://example.com/';

describe('options', () => {
  test('fills in what was left out', () => {
    assert.deepEqual(checkOptions({ url }), {
      url, output: 'film.mp4', width: 1280, height: 720, scale: 1, seconds: 5, fps: 60, skip: 0,
      quality: 18, seed: undefined, browser: undefined, beforePicture: undefined,
    });
  });

  test('turns the path of a file into an address', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'page-recorder-')), 'a page.html');
    writeFileSync(file, '');
    assert.equal(checkOptions({ url: file }).url, pathToFileURL(file).href);
  });

  for (const [why, wrong, message] of [
    ['no address', {}, /address/i],
    ['a file that is not there', { url: 'nowhere.html' }, /nowhere\.html/],
    ['another kind of address', { url: 'ftp://example.com' }, /http/],
    ['zero seconds', { url, seconds: 0 }, /seconds/],
    ['a word for a number', { url, fps: NaN }, /fps/],
    ['more than 240 fps', { url, fps: 1000 }, /fps/],
    ['a negative skip', { url, skip: -1 }, /skip/],
    ['half a pixel', { url, width: 100.5 }, /width/],
    ['an odd size, which MP4 cannot hold', { url, width: 101 }, /even/],
    ['a file that is not MP4', { url, output: 'film.gif' }, /\.mp4/],
    ['a quality out of range', { url, quality: 99 }, /quality/],
  ]) {
    test(`refuses ${why}`, () => assert.throws(() => checkOptions(wrong), message));
  }
});

describe('command line', () => {
  test('reads every flag', () => {
    const { options } = readArguments([
      url, '--size', '1080x1920', '--seconds', '8.5', '--fps', '30', '--scale', '2', '--skip', '1',
      '--quality', '20', '--seed', '7', '--browser', '/some/chrome', '--output', 'out.mp4',
    ]);
    assert.deepEqual(options, {
      url, width: 1080, height: 1920, seconds: 8.5, fps: 30, scale: 2, skip: 1,
      quality: 20, seed: 7, browser: '/some/chrome', output: 'out.mp4',
    });
  });

  test('has short forms', () => {
    assert.deepEqual(readArguments([url, '-o', 'a.mp4', '-s', '640x480', '-t', '2', '-r', '24']).options, {
      url, output: 'a.mp4', width: 640, height: 480, seconds: 2, fps: 24,
    });
  });

  test('knows when help or the version is asked for', () => {
    assert.equal(readArguments(['--help']).help, true);
    assert.equal(readArguments(['--version']).version, true);
  });

  test('refuses a size it cannot read, an unknown flag and a second address', () => {
    assert.throws(() => readArguments([url, '--size', 'big']), /1280x720/);
    assert.throws(() => readArguments([url, '--colour', 'red']), /--colour/);
    assert.throws(() => readArguments([url, url]), /one address/);
  });
});
