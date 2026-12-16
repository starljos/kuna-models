// Tiny static server for docs/ (node tools/serve.mjs [port]). Exports start() for the page check.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.glb': 'model/gltf-binary' };
export function start(port = 0) {
  const srv = http.createServer((req, res) => {
    const p = path.normalize(path.join(docs, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    const f = p.endsWith(path.sep) ? p + 'index.html' : p;
    if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r(srv)));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = await start(Number(process.argv[2]) || 8080);
  console.log('http://127.0.0.1:' + srv.address().port + '/');
}
