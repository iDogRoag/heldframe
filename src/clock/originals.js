// Keeps the browser's own functions before they are replaced, because the clock
// itself still has to wait for real things: a drawn frame, a video that seeks.

export function keepOriginals() {
  const property = (owner, name) => Object.getOwnPropertyDescriptor(owner.prototype, name);
  const requestAnimationFrame = window.requestAnimationFrame.bind(window);
  const setTimeout = window.setTimeout.bind(window);
  const media = HTMLMediaElement.prototype;
  const animation = Animation.prototype;

  // A message is the quickest way to let everything that is queued run first.
  const channel = new MessageChannel();
  const waiting = [];
  channel.port1.onmessage = () => waiting.shift()?.();

  // Chrome draws nothing in a hidden frame from another website, so a page inside
  // a page does not wait for long, and hardly at all once it knows.
  const HIDDEN_MS = 50;
  let isHidden = false;
  const nextFrame = () => new Promise(resolve => {
    requestAnimationFrame(() => { isHidden = false; resolve(); });
    if (window.top !== window) setTimeout(() => { isHidden = true; resolve(); }, isHidden ? 0 : HIDDEN_MS);
  });

  return {
    requestAnimationFrame,
    wait: ms => new Promise(resolve => { setTimeout(resolve, ms); }),
    breath: () => new Promise(resolve => {
      waiting.push(resolve);
      channel.port2.postMessage(0);
    }),
    async frames(count) {
      for (let i = 0; i < count; i += 1) await nextFrame();
    },
    media: {
      play: media.play,
      load: media.load,
      src: property(HTMLMediaElement, 'src'),
      ended: property(HTMLMediaElement, 'ended'),
      pause: media.pause,
      paused: property(HTMLMediaElement, 'paused'),
      currentTime: property(HTMLMediaElement, 'currentTime'),
      playbackRate: property(HTMLMediaElement, 'playbackRate'),
    },
    animation: {
      play: animation.play,
      pause: animation.pause,
      finish: animation.finish,
      playbackRate: property(Animation, 'playbackRate'),
      currentTime: property(Animation, 'currentTime'),
      startTime: property(Animation, 'startTime'),
      cancel: animation.cancel,
    },
    animate: Element.prototype.animate,
    attachShadow: Element.prototype.attachShadow,
    createElement: Document.prototype.createElement,
    getAnimations: {
      document: Document.prototype.getAnimations,
      shadow: ShadowRoot.prototype.getAnimations,
      element: Element.prototype.getAnimations,
    },
  };
}
