// CSS animations, CSS transitions and element.animate().
//
// The browser moves these by itself, away from the page's scripts. So each one
// gets a playback rate of zero, and is put at its place by hand. With a rate of
// zero it still counts as running, so everything else keeps working: the page
// can pause it, and `animation-play-state` is still obeyed.
//
// The place is written down here as well, so that it never depends on the browser.

export function holdAnimations(clock, real) {
  const TINY = 1e-6;
  const HAIR = 1e-4;
  // animation -> { rate: the speed the page wants, place: its own time, at: when it was last moved }
  const held = new Map();
  const shadows = new Set();

  const setRealRate = (animation, rate) => real.animation.playbackRate.set.call(animation, rate);
  const setRealPlace = (animation, place) => real.animation.currentTime.set.call(animation, place);
  const endOf = animation => animation.effect?.getComputedTiming().endTime ?? 0;
  const beginningOf = (animation, rate) => (rate < 0 ? endOf(animation) : 0);

  function put(animation, changes) {
    const own = { ...held.get(animation), ...changes, at: clock.now };
    held.set(animation, own);
    setRealRate(animation, 0);
    // Chrome draws an animation that has just been paused at its start, and does not
    // look again when it is given the time it already has. A hair beside it is enough.
    const nudge = own.place > 0 ? -HAIR : HAIR;
    setRealPlace(animation, animation.playState === 'paused' ? own.place + nudge : own.place);
  }

  /** Takes an animation over, at its beginning or at the place it is given. */
  function hold(animation, given) {
    if (held.has(animation) || animation.timeline !== document.timeline) return;
    const { playState } = animation;
    if (playState !== 'running' && playState !== 'paused') return;
    const rate = real.animation.playbackRate.get.call(animation);
    // If it runs, it started a moment ago in real time, which does not count.
    const own = playState === 'paused'
      ? real.animation.currentTime.get.call(animation) ?? 0
      : beginningOf(animation, rate);
    put(animation, { rate, place: given ?? own });
  }

  function letGo(animation) {
    const own = held.get(animation);
    if (!own) return;
    held.delete(animation);
    setRealRate(animation, own.rate);
  }

  function finish(animation) {
    letGo(animation);
    real.animation.finish.call(animation); // the browser sends the "end" events
  }

  function moveOne(animation, { rate, place, at }) {
    if (animation.playState === 'idle') { letGo(animation); return; }
    if (animation.playState === 'paused') { put(animation, { place }); return; }
    const next = place + (clock.now - at) * rate;
    const over = rate > 0 ? next >= endOf(animation) - TINY : rate < 0 && next <= TINY;
    if (over) finish(animation);
    else put(animation, { place: next });
  }

  function catchNew() {
    for (const animation of real.getAnimations.document.call(document)) hold(animation);
    for (const root of shadows) {
      if (root.host.isConnected) for (const animation of real.getAnimations.shadow.call(root)) hold(animation);
    }
  }

  const change = (owner, name, make) => { owner.prototype[name] = make; };

  // Animations go to the page already held, so what it does with them counts.
  change(Element, 'animate', function animate(...values) {
    const animation = real.animate.apply(this, values);
    hold(animation);
    return animation;
  });
  for (const [owner, own] of [[Document, 'document'], [ShadowRoot, 'shadow'], [Element, 'element']]) {
    change(owner, 'getAnimations', function getAnimations(...values) {
      const animations = real.getAnimations[own].apply(this, values);
      animations.forEach(animation => hold(animation));
      return animations;
    });
  }
  change(Element, 'attachShadow', function attachShadow(...values) {
    const root = real.attachShadow.apply(this, values);
    shadows.add(root);
    return root;
  });

  change(Animation, 'play', function play() {
    real.animation.play.call(this);
    hold(this);
  });
  change(Animation, 'finish', function finishNow() { finish(this); });
  change(Animation, 'pause', function pause() {
    real.animation.pause.call(this);
    hold(this);
    if (held.has(this)) put(this, {});
  });
  change(Animation, 'cancel', function cancel() {
    letGo(this);
    real.animation.cancel.call(this);
  });
  change(Animation, 'reverse', function reverse() {
    const own = held.get(this);
    if (!own) {
      setRealRate(this, -real.animation.playbackRate.get.call(this));
      this.play();
      return;
    }
    const rate = -own.rate;
    // Turning round half-way goes on from there; only at an edge does it start over.
    const atEdge = rate < 0 ? own.place <= 0 : own.place >= endOf(this);
    if (this.playState === 'paused') real.animation.play.call(this);
    put(this, { rate, place: atEdge ? beginningOf(this, rate) : own.place });
  });

  function setRate(rate) {
    if (held.has(this)) put(this, { rate });
    else setRealRate(this, rate);
  }
  change(Animation, 'updatePlaybackRate', setRate);
  Object.defineProperty(Animation.prototype, 'playbackRate', {
    get() { return held.get(this)?.rate ?? real.animation.playbackRate.get.call(this); },
    set: setRate,
    configurable: true,
  });
  Object.defineProperty(Animation.prototype, 'currentTime', {
    get() { return held.get(this)?.place ?? real.animation.currentTime.get.call(this); },
    set(place) {
      if (held.has(this) && place !== null) {
        put(this, { place: Number(place) });
      } else {
        setRealPlace(this, place);
        if (place !== null) hold(this, Number(place));
      }
    },
    configurable: true,
  });
  // The page counts from the held clock, the browser from its own.
  Object.defineProperty(Animation.prototype, 'startTime', {
    get() {
      const own = held.get(this);
      if (!own) return real.animation.startTime.get.call(this);
      return this.playState === 'paused' || own.rate === 0 ? null : own.at - own.place / own.rate;
    },
    set(moment) {
      if (moment === null || this.timeline !== document.timeline) {
        real.animation.startTime.set.call(this, moment);
        return;
      }
      if (this.playState !== 'running') this.play();
      const own = held.get(this);
      if (own) put(this, { place: (clock.now - Number(moment)) * own.rate });
    },
    configurable: true,
  });

  return {
    /** Finds animations that have just begun and stops them at their beginning. */
    catchNew,
    /** Puts every animation where it belongs at this moment. */
    move() {
      for (const [animation, own] of [...held]) moveOne(animation, own);
    },
  };
}
