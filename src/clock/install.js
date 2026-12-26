// Runs inside the page, before any of its own scripts. Time in the page then
// stands still, and only moves when somebody calls `window.__pageClock`.

export function install(parts, { seed }) {
  if (window.__pageClock) return;

  const SCREEN_MS = 1000 / 60;
  const TINY = 1e-6; // keeps rounding errors from adding a step

  const real = parts.keepOriginals();
  const clock = { now: 0 };
  parts.holdTime(clock);
  const animations = parts.holdAnimations(clock, real);
  const timers = parts.holdTimers(clock, real, animations);
  const videos = parts.holdVideos(clock, real);
  if (seed !== undefined) parts.seedRandom(seed);

  // While the page loads, real time passes. Catch every animation as it appears,
  // so that a short one is not over before the first picture.
  let started = false;
  const watch = () => {
    if (started) return;
    animations.catchNew();
    real.requestAnimationFrame(watch);
  };
  real.requestAnimationFrame(watch);

  /** Moves to a moment, the way a browser does for one screen refresh. */
  async function step(moment, { isLast }) {
    await timers.runUntil(moment);
    clock.now = moment;
    animations.move();
    videos.move();
    // Finding a video's picture is slow, so only the last step does it. It does it
    // first for pages that copy a video to a canvas in a frame callback, and again
    // for pages that set a video's time there.
    if (isLast) await videos.show();
    timers.drawFrames();
    await real.breath();
    animations.catchNew();
    if (isLast) await videos.show();
  }

  async function moveTo(moment) {
    if (!(moment >= clock.now)) {
      throw new Error(`The clock cannot run backwards, from ${clock.now} to ${moment} ms.`);
    }
    started = true;
    animations.catchNew();
    const from = clock.now;
    // A page expects about 60 refreshes a second, also when the film has fewer pictures.
    const steps = Math.max(1, Math.ceil((moment - from) / SCREEN_MS - TINY));
    for (let i = 1; i < steps; i += 1) await step(from + ((moment - from) * i) / steps, { isLast: false });
    await step(moment, { isLast: true });
    // The browser now draws, and tells the page which animations have ended.
    await real.frames(2);
    animations.catchNew();
  }

  window.__pageClock = {
    /** The time in the page, in milliseconds since it was opened. */
    get now() { return clock.now; },
    /** Moves the time forward to a moment, in milliseconds. */
    moveTo,
    /** Moves the time forward by some milliseconds. */
    advance: ms => moveTo(clock.now + ms),
    /** Waits, in real time, until fonts and videos can be shown. */
    async ready() {
      await Promise.all([document.fonts.ready, videos.ready()]);
    },
  };
}
