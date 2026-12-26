import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { openLab } from './helpers/lab.js';

let lab;
before(async () => { lab = await openLab(); });
after(() => lab.close());

/** How far an element has moved to the right, in pixels. */
const shift = (page, selector) => page.evaluate(s => {
  const [host, inner] = s.split(' >>> ');
  const outer = document.querySelector(host);
  const element = inner ? outer.shadowRoot.querySelector(inner) : outer;
  return new DOMMatrix(getComputedStyle(element).transform).m41;
}, selector);

const near = (actual, expected, slack = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= slack, `expected about ${expected}, got ${actual}`);

const rest = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('time', () => {
  test('stands still until it is moved', async () => {
    const { page, at } = await lab.open('timers.html');
    await rest(200);
    assert.equal(await page.evaluate(() => performance.now()), 0);
    await at(250);
    assert.equal(await page.evaluate(() => performance.now()), 250);
    assert.equal(await page.evaluate(() => document.timeline.currentTime), 250);
  });

  test('Date follows the clock and still works as Date', async () => {
    const { page, at } = await lab.open('timers.html');
    await at(1000);
    const seen = await page.evaluate(() => ({ ...born, passed: Date.now() - born.date }));
    assert.equal(seen.passed, 1000);
    assert.equal(seen.made, seen.date);
    assert.equal(seen.text, 'string');
    assert.equal(seen.fixed, +new Date(2020, 0, 1));
    assert.equal(seen.isDate, true);
  });

  test('never runs backwards', async () => {
    const { at } = await lab.open('timers.html');
    await at(500);
    await assert.rejects(at(400), /backwards/);
  });
});

describe('timers', () => {
  test('run in order, each at its own moment', async () => {
    const { page, at } = await lab.open('timers.html');
    await at(1000);
    assert.deepEqual(await page.evaluate(() => log), [
      ['early', 100], ['again', 200], ['late', 300], ['again', 400], ['again', 600],
    ]);
  });

  test('a timer that restarts itself at once does not stop the clock', async () => {
    const { page, at } = await lab.open('timers.html');
    await at(1000);
    const zeros = await page.evaluate(() => window.zeros);
    assert.ok(zeros > 200 && zeros < 300, `ran ${zeros} times`);
  });
});

describe('requestAnimationFrame', () => {
  test('draws exactly at the asked moment', async () => {
    const { page, at } = await lab.open('frames.html');
    for (const moment of [0, 100, 500, 1000]) {
      await at(moment);
      near(await shift(page, '#box'), moment / 10);
    }
    assert.equal(await page.evaluate(() => window.neverRuns), undefined);
  });

  test('keeps at least 60 pictures a second when the film has fewer', async () => {
    const { page, at } = await lab.open('frames.html');
    for (let i = 0; i <= 30; i += 1) await at(i * 1000 / 30);
    const stamps = await page.evaluate(() => window.stamps);
    assert.equal(stamps.length, 61);
    near(stamps[1], 1000 / 60);
  });
});

describe('CSS animation', () => {
  test('is at the right place at known moments', async () => {
    const { page, at } = await lab.open('css-animation.html');
    await rest(300); // real time must not count
    for (const [moment, moves, late, loops] of [[0, 0, 0, 0], [250, 50, 0, 50], [750, 150, 50, 150], [1250, 200, 150, 50], [2000, 200, 200, 0]]) {
      await at(moment);
      near(await shift(page, '#moves'), moves);
      near(await shift(page, '#late'), late);
      near(await shift(page, '#loops'), loops);
    }
  });

  test('can be paused and resumed by the page', async () => {
    const { page, at } = await lab.open('css-animation.html');
    await at(500);
    near(await shift(page, '#stops'), 50);
    await at(1000);
    near(await shift(page, '#stops'), 100);
  });

  test('tells the page when it ends', async () => {
    const { page, at } = await lab.open('css-animation.html');
    for (let t = 0; t <= 2000; t += 50) await at(t);
    const ended = Object.fromEntries(await page.evaluate(() => window.ended));
    near(ended.moves, 1000, 50);
    near(ended.late, 1500, 50);
  });

  test('starts from its beginning even when the page loads slowly', async () => {
    const { page, at } = await lab.open('slow-load.html');
    await at(200);
    near(await shift(page, '#box'), 100);
  });

  test('is found inside a shadow root', async () => {
    const { page, at } = await lab.open('css-animation.html');
    await at(400);
    near(await shift(page, '#open-host >>> p'), 80);
  });
});

describe('CSS transition', () => {
  test('is at the right place at known moments', async () => {
    const { page, at } = await lab.open('css-transition.html');
    const width = () => page.evaluate(() => box.getBoundingClientRect().width);
    for (const [moment, wide] of [[0, 100], [490, 100], [750, 150], [1000, 200], [1250, 250], [1500, 300], [2000, 300]]) {
      await at(moment);
      near(await width(), wide);
    }
    assert.equal((await page.evaluate(() => window.ended)).length, 1);
  });

  test('is right even when one step jumps over its start', async () => {
    const { page, at } = await lab.open('css-transition.html');
    await at(1000);
    near(await page.evaluate(() => box.getBoundingClientRect().width), 200);
  });
});

describe('script animation (element.animate)', () => {
  test('plays, starts ahead, turns round and pauses', async () => {
    const { page, at } = await lab.open('script-animation.html');
    await at(200);
    near(await shift(page, '#plain'), 40);
    near(await shift(page, '#ahead'), 140);
    await at(500);
    near(await shift(page, '#turns'), 60);
    near(await shift(page, '#held'), 60);
    await at(700);
    near(await shift(page, '#held'), 80);
    assert.equal(await page.evaluate(() => window.rate), 1);
  });

  test('keeps its promise to finish', async () => {
    const { page, at } = await lab.open('script-animation.html');
    for (let t = 0; t <= 1200; t += 50) await at(t);
    near(await page.evaluate(() => window.finishedAt), 1000, 50);
  });
});

describe('video', () => {
  /** The number of the picture a video shows. Pictures 0, 1, 2… last 100 ms each. */
  const picture = (page, id) => page.evaluate(i => brightness(document.getElementById(i)), id).then(numberOf);
  const numberOf = level => Math.round((level - DARKEST) / STEP);
  const DARKEST = 20;
  const STEP = 7;

  test('shows the right picture at known moments', async () => {
    const { page, at } = await lab.open('video.html');
    await rest(300); // autoplay must not run ahead
    for (const [moment, number] of [[0, 0], [100, 1], [250, 2], [1000, 10], [2500, 25]]) {
      await at(moment);
      assert.equal(await picture(page, 'film'), number, `at ${moment} ms`);
    }
  });

  test('loops, or ends once and says so', async () => {
    const { page, at } = await lab.open('video.html');
    for (let t = 0; t <= 3500; t += 250) await at(t);
    assert.equal(await picture(page, 'round'), 5);
    assert.equal(await picture(page, 'film'), 29);
    const { ended, paused, log } = await page.evaluate(() => ({ ended: film.ended, paused: film.paused, log: window.log }));
    assert.deepEqual({ ended, paused }, { ended: true, paused: true });
    assert.deepEqual(log, [['ended', 3000]]);
  });

  test('obeys play, pause, speed and seeking by the page', async () => {
    const { page, at } = await lab.open('video.html');
    await at(400);
    assert.equal(await picture(page, 'fast'), 0);
    assert.equal(await page.evaluate(() => fast.paused), true);
    await at(750);
    assert.equal(await picture(page, 'fast'), 5);
    assert.equal(await page.evaluate(() => fast.currentTime), 0.5);
    assert.equal(await page.evaluate(() => fast.paused), false);
    await at(1400);
    assert.equal(await picture(page, 'fast'), 10);
    await at(1600);
    assert.equal(await picture(page, 'fast'), 20);
    assert.equal(await picture(page, 'still'), 0);
  });
});

describe('Math.random', () => {
  test('gives the same numbers for the same seed', async () => {
    const numbers = async seed => (await lab.open('random.html', { seed })).page.evaluate(() => window.numbers);
    const [one, again, other] = [await numbers(1), await numbers(1), await numbers(2)];
    assert.deepEqual(one, again);
    assert.notDeepEqual(one, other);
    assert.ok(one.every(n => n >= 0 && n < 1));
  });
});
