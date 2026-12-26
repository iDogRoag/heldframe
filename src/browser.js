// Finds a browser to record with and opens it.
import { chromium } from 'playwright-core';

const FLAGS = [
  '--hide-scrollbars',
  '--mute-audio',
  '--autoplay-policy=no-user-gesture-required',
  // Pictures are asked for one by one, so there is no screen to wait for.
  '--disable-frame-rate-limit',
];

/**
 * Opens Chrome if it is installed, else the Chromium that Playwright downloads.
 * @param {string} [path] a browser of your own choice
 */
export async function launchBrowser(path) {
  if (path) return chromium.launch({ executablePath: path, args: FLAGS });
  try {
    return await chromium.launch({ channel: 'chrome', args: FLAGS });
  } catch (noChrome) {
    try {
      return await chromium.launch({ args: FLAGS });
    } catch {
      throw new Error(
        'No browser found. Install Google Chrome, or run "npx playwright-core install chromium".',
        { cause: noChrome },
      );
    }
  }
}
