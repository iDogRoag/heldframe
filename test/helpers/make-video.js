// Makes a test video of plain grey pictures, ten a second. Each picture is
// 7 steps brighter than the one before, so its brightness tells its number.
import { execFileSync } from 'node:child_process';

export function makeCountingVideo(path, seconds) {
  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'lavfi', '-i', `color=black:s=64x64:r=10:d=${seconds},format=gray,geq=lum='20+N*7'`,
    '-c:v', 'libvpx', '-b:v', '1M', '-g', '10', '-pix_fmt', 'yuv420p', path,
  ]);
}
