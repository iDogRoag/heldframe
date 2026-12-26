// Everything a script can ask for the time: performance.now, Date and
// document.timeline.

export function holdTime(clock) {
  const RealDate = window.Date;
  const opened = RealDate.now();
  const today = () => Math.round(opened + clock.now);

  performance.now = () => clock.now;
  Object.defineProperty(document.timeline, 'currentTime', { get: () => clock.now, configurable: true });

  window.Date = new Proxy(RealDate, {
    construct: (target, values, asked) => Reflect.construct(target, values.length ? values : [today()], asked),
    apply: () => new RealDate(today()).toString(),
    get: (target, name) => (name === 'now' ? today : Reflect.get(target, name)),
  });
  RealDate.prototype.constructor = window.Date; // so that `new Date().constructor === Date`
}
