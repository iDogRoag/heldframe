// Reads what the user asked for, and refuses what cannot work with one clear line.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const DEFAULTS = {
  output: 'film.mp4', width: 1280, height: 720, scale: 1, seconds: 5, fps: 60, skip: 0, quality: 18,
};
const LIMITS = {
  width: { from: 2, to: 8192, whole: true },
  height: { from: 2, to: 8192, whole: true },
  scale: { above: 0, to: 8 },
  seconds: { above: 0, to: 3600 },
  fps: { above: 0, to: 240 },
  skip: { from: 0, to: 3600 },
  quality: { from: 0, to: 51 },
  seed: { from: 0, to: 2 ** 32 - 1, whole: true, optional: true },
};

/** A mistake of the user, not of the program. Shown without technical details. */
export class OptionError extends Error {}

function checkNumber(name, value) {
  const { from, above, to, whole, optional } = LIMITS[name];
  if (value === undefined && optional) return;
  const lowest = from === undefined ? `more than ${above}` : `from ${from}`;
  const inside = Number.isFinite(value) && value <= to && (from === undefined ? value > above : value >= from);
  if (!inside || (whole && !Number.isInteger(value))) {
    throw new OptionError(`"${name}" must be a ${whole ? 'whole ' : ''}number ${lowest} up to ${to}.`);
  }
}

function readAddress(text) {
  if (!text) throw new OptionError('Give the address of a page, or the path of an HTML file.');
  if (/^(https?|file):\/\//i.test(text)) return text;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(text)) {
    throw new OptionError(`Cannot open ${text}. The address must start with http:// or https://.`);
  }
  const path = resolve(text);
  if (!existsSync(path)) throw new OptionError(`There is no file ${text}. A website needs https:// in front.`);
  return pathToFileURL(path).href;
}

/** Fills in what is missing and checks the rest. */
export function checkOptions(given = {}) {
  const { url, seed, browser, beforePicture } = given;
  const known = Object.fromEntries(Object.entries(DEFAULTS).map(([name, value]) => [name, given[name] ?? value]));
  const options = { url: readAddress(url), ...known, seed, browser, beforePicture };

  for (const name of Object.keys(LIMITS)) checkNumber(name, options[name]);
  if (!/\.mp4$/i.test(options.output)) throw new OptionError('The film must be an .mp4 file.');
  const size = [options.width * options.scale, options.height * options.scale];
  if (size.some(side => side % 2 !== 0)) {
    throw new OptionError(`An MP4 needs an even width and height, and this would be ${size.join('x')}.`);
  }
  return options;
}

const FLAGS = {
  output: { type: 'string', short: 'o' },
  size: { type: 'string', short: 's' },
  seconds: { type: 'string', short: 't' },
  fps: { type: 'string', short: 'r' },
  scale: { type: 'string' },
  skip: { type: 'string' },
  quality: { type: 'string' },
  seed: { type: 'string' },
  browser: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
};
const NUMBERS = ['seconds', 'fps', 'scale', 'skip', 'quality', 'seed'];

function readSize(text) {
  const found = /^(\d+)x(\d+)$/i.exec(text);
  if (!found) throw new OptionError(`Cannot read the size "${text}". Write it like 1280x720.`);
  return { width: Number(found[1]), height: Number(found[2]) };
}

/** Reads the words after the command. */
export function readArguments(words) {
  let parsed;
  try {
    parsed = parseArgs({ args: words, options: FLAGS, allowPositionals: true });
  } catch (error) {
    throw new OptionError(error.message);
  }
  const { values: { help = false, version = false, size, ...rest }, positionals } = parsed;
  if (positionals.length > 1) throw new OptionError('Give only one address.');
  const numbers = NUMBERS.filter(name => name in rest).map(name => [name, Number(rest[name] || NaN)]);
  return {
    help,
    version,
    options: { url: positionals[0], ...rest, ...Object.fromEntries(numbers), ...(size && readSize(size)) },
  };
}
