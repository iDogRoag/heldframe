// A small file server for the tests. It answers range requests, because a
// browser can only seek in a video when the server supports them.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.webm': 'video/webm' };

export async function serve(folder) {
  const server = createServer(async (request, response) => {
    const path = normalize(new URL(request.url, 'http://localhost').pathname);
    if (path === '/slow.png') {
      // Keeps the page loading for longer than its animation lasts.
      setTimeout(() => response.writeHead(404).end(), 1000);
      return;
    }
    let body;
    try {
      body = await readFile(join(folder, path));
    } catch {
      response.writeHead(404).end();
      return;
    }
    const headers = { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'accept-ranges': 'bytes' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    if (!range) {
      response.writeHead(200, headers).end(body);
      return;
    }
    const first = Number(range[1]);
    const last = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    response.writeHead(206, { ...headers, 'content-range': `bytes ${first}-${last}/${body.length}` });
    response.end(body.subarray(first, last + 1));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
