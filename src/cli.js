#!/usr/bin/env node
import { createRequire } from 'node:module';
import { record } from './index.js';
import { readArguments } from './options.js';

const { name, version } = createRequire(import.meta.url)('../package.json');

const HELP = `Records a web page as a smooth MP4.

  ${name} <address or HTML file> [options]

  -o, --output <file>    the film                                  film.mp4
  -s, --size <WxH>       size of the window                        1280x720
  -t, --seconds <n>      length of the film                        5
  -r, --fps <n>          pictures a second                         60
      --scale <n>        pixels for each point; 2 doubles the size 1
      --skip <n>         seconds to leave out at the beginning     0
      --quality <n>      0 is best, 51 is worst                    18
      --seed <n>         the same "random" numbers every time
      --browser <path>   a browser of your own choice
  -h, --help             this text
  -v, --version          the version

It needs Google Chrome (or Playwright's Chromium) and ffmpeg.`;

/** Shows how far it is, on one line, when somebody is watching. */
const showProgress = ({ number, count }) => {
  if (process.stderr.isTTY) process.stderr.write(`\r${number + 1} of ${count} pictures`);
};

async function main() {
  const { help, version: wantsVersion, options } = readArguments(process.argv.slice(2));
  if (help) { console.log(HELP); return; }
  if (wantsVersion) { console.log(version); return; }
  const { output, pictures, width, height } = await record({ ...options, beforePicture: showProgress });
  if (process.stderr.isTTY) process.stderr.write('\r\x1b[K');
  console.log(`${output}: ${pictures} pictures, ${width}x${height}`);
}

main().catch(error => {
  console.error(`${name}: ${error.message}`);
  process.exitCode = 1;
});
