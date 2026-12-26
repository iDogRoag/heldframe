// The library: record() makes a film, clockScript() is the clock by itself.
import { launchBrowser } from './browser.js';
import { startFilm } from './film.js';
import { checkOptions } from './options.js';
import { openPage } from './page.js';

export { clockScript } from './clock/script.js';

/**
 * Records a web page as an MP4.
 *
 * @param {object} options
 * @param {string} options.url an address, or the path of an HTML file
 * @param {string} [options.output] the film, "film.mp4" if left out
 * @param {number} [options.width] width of the window, 1280
 * @param {number} [options.height] height of the window, 720
 * @param {number} [options.scale] pixels for each point, 1. With 2 the film is twice as wide and high
 * @param {number} [options.seconds] length of the film, 5
 * @param {number} [options.fps] pictures a second, 60
 * @param {number} [options.skip] seconds of the page to leave out at the beginning, 0
 * @param {number} [options.quality] ffmpeg's CRF: lower is better and bigger, 18
 * @param {number} [options.seed] makes Math.random give the same numbers every time
 * @param {string} [options.browser] path of a browser, instead of the Chrome it finds
 * @param {(moment: { page: import('playwright-core').Page, number: number, count: number, time: number }) => unknown}
 *   [options.beforePicture] called before each picture, for example to click something
 * @returns {Promise<{ output: string, pictures: number, width: number, height: number }>}
 */
export async function record(options) {
  const settings = checkOptions(options);
  const { output, fps, seconds, scale, beforePicture } = settings;
  const count = Math.max(1, Math.round(seconds * fps));

  const browser = await launchBrowser(settings.browser);
  try {
    const { page, advance, picture } = await openPage(browser, settings);
    const film = await startFilm(settings);
    try {
      for (let number = 0; number < count; number += 1) {
        await beforePicture?.({ page, number, count, time: number / fps });
        await advance(number === 0 ? 0 : 1000 / fps);
        await film.add(await picture());
      }
      await film.finish();
    } catch (error) {
      await film.giveUp();
      throw error;
    }
  } finally {
    await browser.close();
  }
  return { output, pictures: count, width: settings.width * scale, height: settings.height * scale };
}
