// setTimeout, setInterval and requestAnimationFrame.

export function holdTimers(clock, real, animations) {
  // Like a browser: timers that keep starting each other wait at least 4 ms.
  const DEEP = 5;
  const SHORTEST_WHEN_DEEP = 4;

  const timers = new Map();
  const frames = new Map();
  let lastId = 0;
  let depth = 0; // how many timers led to the one that runs now

  const nextId = () => { lastId += 1; return lastId; };

  const call = (callback, ...values) => {
    try {
      if (typeof callback === 'function') callback.apply(window, values);
      else (0, eval)(String(callback));
    } catch (error) {
      reportError(error); // the same as an error in a real timer
    }
  };

  const delayOf = (ms, level) => Math.max(level > DEEP ? SHORTEST_WHEN_DEEP : 0, Number(ms) || 0);

  const start = (callback, ms, values, repeats) => {
    const id = nextId();
    const level = depth + 1;
    timers.set(id, { callback, ms, values, repeats, level, at: clock.now + delayOf(ms, level) });
    return id;
  };

  const stop = id => { timers.delete(Number(id)); };

  window.setTimeout = (callback, ms, ...values) => start(callback, ms, values, false);
  window.setInterval = (callback, ms, ...values) => start(callback, ms, values, true);
  window.clearTimeout = stop;
  window.clearInterval = stop;
  window.requestAnimationFrame = callback => {
    const id = nextId();
    frames.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = id => { frames.delete(Number(id)); };

  /** The timer that is due first, up to a moment. Timers of one moment keep their order. */
  const nextDue = moment => {
    let first = null;
    for (const [id, timer] of timers) {
      if (timer.at <= moment && (!first || timer.at < first.timer.at)) first = { id, timer };
    }
    return first;
  };

  const run = ({ id, timer }) => {
    if (timer.repeats) {
      const level = timer.level + 1;
      // Map.set on a known id keeps its place, so take it out first.
      timers.delete(id);
      timers.set(id, { ...timer, level, at: timer.at + Math.max(1, delayOf(timer.ms, level)) });
    } else {
      timers.delete(id);
    }
    depth = timer.level;
    call(timer.callback, ...timer.values);
  };

  return {
    /** Runs all timers up to a moment, each with the clock at its own time. */
    async runUntil(moment) {
      for (let due = nextDue(moment); due; due = nextDue(moment)) {
        if (due.timer.at > clock.now) {
          clock.now = due.timer.at;
          animations.move();
        }
        run(due);
        await real.breath(); // promises and messages the timer has started
        depth = 0; // only now, because a promise may start the next timer
        animations.catchNew();
      }
    },

    /** Calls what waits for the next frame. What asks again waits for the one after. */
    drawFrames() {
      const due = [...frames];
      for (const [id, callback] of due) {
        // One callback may cancel a later one.
        if (frames.delete(id)) call(callback, clock.now);
      }
    },
  };
}
