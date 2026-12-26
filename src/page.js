// Opens the page with the clock inside, moves its time and takes its picture.
import { clockScript } from './clock/script.js';

const QUIET_NETWORK_MS = 5000;
const SLOWEST_INNER_STEP_MS = 2000;
const SLOWEST_INNER_LOAD_MS = 12_000;

/** Opens the page and waits until it is ready for the first picture. */
export async function openPage(browser, { url, width, height, scale, skip, seed }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
  await context.addInitScript(clockScript({ seed }));
  const page = await context.newPage();
  await visit(page, url);
  const clocks = findClocks(page);

  await clocks.advance(0); // what the page wants to do "right away"
  // Some pages never stop loading, so this is a chance to finish and not a demand.
  await page.waitForLoadState('networkidle', { timeout: QUIET_NETWORK_MS }).catch(() => {});
  await clocks.ready();
  if (skip > 0) await clocks.advance(skip * 1000);

  const devtools = await context.newCDPSession(page);
  // Pictures taken here would otherwise ignore the scale of the page.
  await devtools.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  return {
    page,
    advance: clocks.advance,
    /** What the page looks like now, as a JPEG. */
    async picture() {
      const { data } = await devtools.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      return Buffer.from(data, 'base64');
    },
  };
}

const isNavigation = (page, request) => request.isNavigationRequest() && request.frame() === page.mainFrame();

async function visit(page, url) {
  let status;
  page.on('response', response => {
    if (isNavigation(page, response.request())) status = response.status();
  });
  try {
    await page.goto(url);
  } catch (error) {
    if (!(status >= 400)) throw new Error(`Could not open ${url}: ${error.message.split('\n')[0]}`, { cause: error });
  }
  if (status >= 400) throw new Error(`The page answered with error ${status}: ${url}`);
}

/** Every frame inside the page has a clock of its own, so all of them are moved together. */
function findClocks(page) {
  // A new address means a new page with a new clock, so the film cannot go on.
  const left = new Promise((resolve, reject) => {
    page.on('request', request => {
      if (isNavigation(page, request)) reject(new Error(`The page went to another address during the film: ${request.url()}`));
    });
    page.on('crash', () => reject(new Error('The page crashed during the film.')));
  });
  left.catch(() => {}); // it is looked at below, each time the clock moves

  // Frames that do not answer, for example because they load only when somebody
  // scrolls to them. They get another chance when they load.
  const silent = new Set();
  page.on('framenavigated', frame => silent.delete(frame));

  const inInnerFrame = async (frame, task, value, longest) => {
    if (silent.has(frame)) return;
    let timer;
    const tooLong = new Promise(resolve => {
      timer = setTimeout(() => { silent.add(frame); resolve(); }, longest);
    });
    // A page may take a frame away at any time, and that is no reason to stop.
    await Promise.race([frame.evaluate(task, value).catch(() => {}), tooLong]);
    clearTimeout(timer);
  };
  const everywhere = (task, value, longest) => {
    const inner = page.frames().filter(frame => frame !== page.mainFrame());
    const all = [page.mainFrame().evaluate(task, value), ...inner.map(frame => inInnerFrame(frame, task, value, longest))];
    return Promise.race([Promise.all(all), left]);
  };
  return {
    advance: ms => everywhere(by => window.__pageClock?.advance(by), ms, SLOWEST_INNER_STEP_MS),
    ready: () => everywhere(() => window.__pageClock?.ready(), undefined, SLOWEST_INNER_LOAD_MS),
  };
}
