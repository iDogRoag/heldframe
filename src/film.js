// Turns pictures into an MP4 with ffmpeg.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { rename, rm } from 'node:fs/promises';

// Chrome's JPEGs use one set of colour numbers and HD video another. Without this
// the colours of the film would be slightly off.
const COLOURS = 'scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p';
const COLOUR_TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

/** Starts a film. It appears under its own name only when it is finished. */
export async function startFilm({ output, fps, quality }) {
  const unfinished = `${output}.part`;
  const ffmpeg = spawn('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
    '-vf', COLOURS, '-c:v', 'libx264', '-crf', String(quality), ...COLOUR_TAGS,
    '-movflags', '+faststart', '-f', 'mp4', unfinished,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let complaint = '';
  ffmpeg.stderr.on('data', text => { complaint += text; });
  ffmpeg.stdin.on('error', () => {}); // ffmpeg stopped early; `closed` says why
  const closed = new Promise(resolve => { ffmpeg.on('close', resolve); });
  try {
    await once(ffmpeg, 'spawn');
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('ffmpeg was not found. Install it first: https://ffmpeg.org/download.html');
    throw error;
  }

  const fail = () => new Error(`ffmpeg could not write ${output}. ${complaint.trim()}`);
  return {
    async add(picture) {
      if (ffmpeg.exitCode !== null) throw fail();
      if (!ffmpeg.stdin.write(picture)) await Promise.race([once(ffmpeg.stdin, 'drain'), closed]);
    },
    async finish() {
      ffmpeg.stdin.end();
      if (await closed !== 0) throw fail();
      await rename(unfinished, output);
    },
    /** Stops and leaves nothing behind. */
    async giveUp() {
      ffmpeg.kill('SIGKILL'); // asked politely, it would wait for the next picture first
      await closed;
      await rm(unfinished, { force: true });
    },
  };
}
