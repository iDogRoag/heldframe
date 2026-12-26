// <video> and <audio>. A playing video is really paused, and is put at the right
// picture each time. The page does not notice: play, pause, paused, currentTime,
// playbackRate, loop and the "ended" event all work as it expects.

export function holdVideos(clock, real) {
  const TINY = 1e-6;
  const INSIDE = 0.0005; // half a millisecond into a picture, never on its edge
  const SLOWEST_LOAD = 10_000;
  const SLOWEST_PICTURE = 100;

  // element -> { on, from, since, shown, source }: playing or not, its time `from` at
  // the clock's moment `since`, the time the browser shows now, and its `src`
  const held = new Map();
  const made = new Set(); // videos made by scripts, which may never be in the document

  // A camera or a live broadcast has no beginning to count from. It is left alone.
  const isLive = video => Boolean(video.srcObject) || video.duration === Infinity;
  const sourceOf = video => video.getAttribute('src');
  const rateOf = video => real.media.playbackRate.get.call(video);
  const say = (video, ...names) => {
    for (const name of names) queueMicrotask(() => video.dispatchEvent(new Event(name)));
  };

  const timeOf = (video, { on, from, since }) =>
    (on && video.duration ? from + ((clock.now - since) / 1000) * rateOf(video) : from);

  /** Starts counting afresh from here, with whatever has changed. */
  const update = (video, changes = {}) => {
    const known = held.get(video);
    const old = (known?.source === sourceOf(video) && known)
      || { source: sourceOf(video), on: false, from: real.media.currentTime.get.call(video), since: clock.now, shown: null };
    held.set(video, { ...old, from: timeOf(video, old), since: clock.now, ...changes });
  };

  /** A video that starts by itself is stopped at its beginning, and counts as playing. */
  const catchAutoplay = ({ target }) => {
    if (!(target instanceof HTMLMediaElement) || real.media.paused.get.call(target) || isLive(target)) return;
    held.set(target, { source: sourceOf(target), on: true, from: 0, since: clock.now, shown: null, hushed: true });
    real.media.pause.call(target);
  };
  /** The page must not hear about that stop. */
  const hush = event => {
    const own = held.get(event.target);
    if (!own?.hushed || !event.isTrusted) return;
    event.stopImmediatePropagation();
    held.set(event.target, { ...own, hushed: false });
  };
  /** Another file means another film, which starts from its own beginning. */
  const forgetOld = ({ target }) => {
    if (held.has(target) && held.get(target).source !== sourceOf(target)) held.delete(target);
  };
  const listen = target => {
    target.addEventListener('emptied', forgetOld, true);
    target.addEventListener('play', catchAutoplay, true);
    target.addEventListener('pause', hush, true);
  };
  listen(window);
  Document.prototype.createElement = function createElement(...values) {
    const element = real.createElement.apply(this, values);
    if (element instanceof HTMLMediaElement) {
      made.add(element);
      listen(element);
    }
    return element;
  };

  const media = HTMLMediaElement.prototype;
  media.load = function load() {
    held.delete(this);
    real.media.load.call(this);
  };
  media.play = function play() {
    if (isLive(this)) return real.media.play.call(this);
    forgetOld({ target: this });
    if (this.preload === 'none') this.preload = 'auto';
    if (!held.get(this)?.on) {
      update(this, this.ended ? { on: true, from: 0 } : { on: true });
      say(this, 'play', 'playing');
    }
    return Promise.resolve();
  };
  media.pause = function pause() {
    const wasOn = held.get(this)?.on;
    real.media.pause.call(this); // also keeps a video from starting by itself later
    if (isLive(this)) return;
    update(this, { on: false });
    if (wasOn) say(this, 'pause');
  };
  const replace = (name, get, set) => Object.defineProperty(media, name, { get, set, configurable: true });
  replace('paused', function paused() {
    return isLive(this) ? real.media.paused.get.call(this) : !held.get(this)?.on;
  });
  replace('ended', function ended() {
    const own = held.get(this);
    return own ? !own.on && own.from >= this.duration : real.media.ended.get.call(this);
  });
  replace(
    'src',
    function src() { return real.media.src.get.call(this); },
    function setSrc(address) {
      held.delete(this);
      real.media.src.set.call(this, address);
    },
  );
  replace(
    'currentTime',
    function currentTime() {
      const own = held.get(this);
      return own ? timeOf(this, own) : real.media.currentTime.get.call(this);
    },
    function setCurrentTime(seconds) {
      if (isLive(this)) real.media.currentTime.set.call(this, seconds);
      else update(this, { from: Number(seconds) });
    },
  );
  replace(
    'playbackRate',
    function playbackRate() { return rateOf(this); },
    function setPlaybackRate(rate) {
      if (held.has(this)) update(this);
      real.media.playbackRate.set.call(this, rate);
    },
  );

  const canShow = video => video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;

  const until = async (test, longest) => {
    for (let waited = 0; waited < longest && !test(); waited += 20) await real.wait(20);
  };

  async function show(video) {
    const own = held.get(video);
    const time = timeOf(video, own);
    if (own.shown === time || video.error) return;
    await until(() => canShow(video) || video.error, SLOWEST_LOAD);
    if (!held.has(video)) return; // the page gave it another file while it loaded
    if (isLive(video)) {
      held.delete(video);
      if (own.on) real.media.play.call(video).catch(() => {});
      return;
    }
    held.set(video, { ...held.get(video), shown: time });
    if (!canShow(video)) return;
    const seeked = new Promise(resolve => { video.addEventListener('seeked', resolve, { once: true }); });
    const drawn = new Promise(resolve => {
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(resolve);
      else resolve();
    });
    real.media.currentTime.set.call(video, time + INSIDE);
    await Promise.race([seeked, real.wait(SLOWEST_LOAD)]);
    await Promise.race([drawn, real.wait(SLOWEST_PICTURE)]);
  }

  return {
    /** Ends or restarts the videos that have reached their end. */
    move() {
      for (const [video, own] of [...held]) {
        const time = timeOf(video, own);
        if (!own.on || !(time >= video.duration - TINY)) continue;
        if (video.loop) {
          update(video, { from: Math.max(0, time - video.duration) % video.duration });
        } else {
          update(video, { on: false, from: video.duration });
          say(video, 'pause', 'ended');
        }
      }
    },

    /** Shows the right picture of every video, and waits until it is there. */
    async show() {
      await Promise.all([...held.keys()].map(show));
    },

    /** Waits until the videos have loaded, and those that start by themselves have started. */
    async ready() {
      const videos = new Set([...made, ...document.querySelectorAll('video')]);
      await Promise.all([...videos].map(async video => {
        if (!video.currentSrc || video.preload === 'none') return;
        await until(() => canShow(video) || video.error, SLOWEST_LOAD);
        if (video.autoplay && canShow(video) && !isLive(video)) await until(() => held.has(video), 2000);
      }));
    },
  };
}
