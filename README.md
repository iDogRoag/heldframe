# heldframe

Records a web page as a smooth MP4.

[![Twelve beads on wires, moved by CSS, JavaScript and a video file](example/film.webp)](example/index.html)

A screen recorder films the page while it runs, so when the computer is busy, the film stutters. heldframe holds the page's clock instead. It moves the time forward by one picture, waits until everything is drawn, takes the picture, and goes on. A picture may take a second to make. The film is still smooth.

CSS animations, CSS transitions, scripts and `<video>` all follow that one clock. You don't change the page.

The film above is [one page](example/index.html) where each colour is moved in a different way. You see a small copy here; the [real film](https://github.com/iDogRoag/heldframe/raw/main/example/film.mp4) has 60 pictures a second.

## Use it

You need [Node](https://nodejs.org) 20 or newer, [ffmpeg](https://ffmpeg.org/download.html), and Google Chrome.

```sh
npm install github:iDogRoag/heldframe
npx heldframe https://example.com --seconds 8 --size 1920x1080 --output film.mp4
```

An HTML file on your computer works too: `npx heldframe my-page.html`.

| Option | What it does | If left out |
|---|---|---|
| `-o`, `--output` | the film, an `.mp4` | `film.mp4` |
| `-s`, `--size` | size of the window | `1280x720` |
| `-t`, `--seconds` | length of the film | `5` |
| `-r`, `--fps` | pictures a second | `60` |
| `--scale` | pixels for each point; `2` doubles the size of the film | `1` |
| `--skip` | seconds of the page to leave out at the beginning | `0` |
| `--quality` | from `0` (best) to `51` (worst) | `18` |
| `--seed` | gives `Math.random` the same numbers every time | not set |
| `--browser` | path of a browser of your own choice | Chrome, or else Playwright's Chromium |

## In a script

```js
import { record } from 'heldframe';

await record({
  url: 'https://example.com',
  output: 'film.mp4',
  width: 1280,
  height: 720,
  seconds: 8,
  fps: 60,
  // Called before each picture. `page` is a Playwright page.
  beforePicture: async ({ page, number }) => {
    if (number === 120) await page.click('#menu');
  },
});
```

If you already use Playwright, you can take only the clock:

```js
import { clockScript } from 'heldframe';

await context.addInitScript(clockScript());
const page = await context.newPage();
await page.goto('https://example.com');
await page.evaluate(() => window.__pageClock.ready());        // fonts and videos have loaded
await page.evaluate(() => window.__pageClock.advance(1500));  // now it is 1.5 seconds later
```

## What it can't do

- **No sound.** The film is silent.
- **MP4 only.** For a GIF or WebM, convert the film with ffmpeg.
- **Slower than real time.** The film above lasts 30 seconds and took a minute and a half to record on a laptop.
- **One address per film.** If the page goes to another address, the recording stops and says so.
- **These keep their own time:** animated GIFs and WebPs, SVG `<animate>`, smooth scrolling (`scroll-behavior: smooth`), web workers, live video such as a camera, and videos inside players from other sites, such as YouTube.
- **Animations in a shadow root written directly in HTML** (`shadowrootmode`) are missed. Those made with `attachShadow` work.
- **Things that arrive from the network during the film** come when they come. Use `--skip` to start after they have loaded.
- **Videos need a server that can seek.** Most can. Python's `http.server` can't, and then a video stays on its first picture.
- **Pages opened as a file** can't use JavaScript modules; Chrome doesn't allow it. Use a local server for those.
- **At 24 or 25 pictures a second**, the page is told that its screen refreshes 72 or 75 times a second. That only matters for scripts that count frames instead of looking at the time.

## Other tools

All of these are good at something else. This is what their own pages said on 26 December 2026.

| | What it is | Unchanged pages | CSS animations and transitions | `<video>` in the page |
|---|---|---|---|---|
| **heldframe** | small command and library | yes | yes | yes |
| [pagereel](https://github.com/iliev-blnk/pagereel) | page to video, and a kit for making reels with an AI agent | yes | yes | only if the page has its own `seek()` |
| [overcrank](https://github.com/upspawn/overcrank) | page to video, very fast for canvas and WebGL | yes | no | when driven by JavaScript |
| [timecut](https://github.com/tungs/timecut) | page to video, the best known of its kind | yes | "will likely not render as intended" | yes |
| [webreel](https://github.com/vercel-labs/webreel) | scripted product demos, with a mouse pointer, key presses and sounds | yes | yes, filmed in real time | filmed in real time |
| [HyperFrames](https://github.com/heygen-com/hyperframes) | a whole system for writing videos in HTML | no, you write the page for it | yes | yes |
| [Remotion](https://github.com/remotion-dev/remotion) | a whole system for writing videos in React | no, you write React for it | [no](https://www.remotion.dev/docs/troubleshooting/css-animations), it has its own way | yes |

**pagereel is the closest.** It also makes GIF, WebM and transparent films, adds sound, and uses several browser pages at once. If your page has no video in it, look at pagereel too. If you are making a video from nothing, use HyperFrames or Remotion.

## How it works

A script goes into the page before the page's own scripts. It is in [`src/clock`](src/clock), in small files with comments.

- **Timers, `requestAnimationFrame`, `Date` and `performance.now`** are replaced, and each timer runs at exactly its own moment.
- **CSS animations and transitions** are given a speed of zero, and are put in their place for each picture. After every timer the clock looks for new ones, so a transition that starts at 1.234 seconds starts there in the film too.
- **Videos** are paused, and are moved to the right picture each time. The page still sees them as playing.

## Tests

```sh
npm test
```

The tests open real pages in Chrome and check where things are at known moments. Some of them record a film and measure its pictures.

## License

[MIT](LICENSE)
