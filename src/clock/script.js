// Puts the parts of the clock together as one script for the browser.
//
// The parts are plain functions that are turned into text and run inside the
// page. That is why they get everything they need as arguments: once they are
// in the page they cannot reach anything in this file.
import { holdAnimations } from './animations.js';
import { install } from './install.js';
import { keepOriginals } from './originals.js';
import { seedRandom } from './random.js';
import { holdTime } from './time.js';
import { holdTimers } from './timers.js';
import { holdVideos } from './videos.js';

const PARTS = { keepOriginals, holdTime, holdTimers, holdAnimations, holdVideos, seedRandom };

/**
 * The clock as text. It has to run before any script of the page, for example
 * with Playwright's `context.addInitScript(clockScript())`.
 * @param {{ seed?: number }} [options] with a seed, Math.random gives the same numbers every time
 */
export function clockScript({ seed } = {}) {
  const parts = Object.entries(PARTS).map(([name, part]) => `${name}: ${part}`);
  return `(${install})({ ${parts.join(',\n')} }, ${JSON.stringify({ seed })});`;
}
