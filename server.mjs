import http from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.PORT || 3000);
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/synth.js', ['synth.js', 'text/javascript; charset=utf-8']],
  ['/midi.js', ['midi.js', 'text/javascript; charset=utf-8']],
  ['/controls.js', ['controls.js', 'text/javascript; charset=utf-8']],
]);
const server = http.createServer(async (req, res) => {
  const host = req.headers.host;
  if (![ `localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}` ].includes(host)) {
    res.writeHead(403).end('Abre la aplicación desde localhost.'); return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Permissions-Policy', 'midi=(self)');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'");
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  const path = new URL(req.url, `http://localhost:${port}`).pathname;
  const entry = files.get(path);
  if (!entry) { res.writeHead(404).end('No encontrado'); return; }
  try {
    const body = await readFile(new URL(`./public/${entry[0]}`, import.meta.url));
    res.writeHead(200, { 'Content-Type': entry[1] });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(500).end('No se pudo cargar la aplicación.'); }
});
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `El puerto ${port} está ocupado. Prueba PORT=3001 npm start.` : error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`\n  WORLDE MINI STUDIO\n  Abre http://localhost:${port} en Edge o Chrome de WINDOWS.\n  Pulsa «Activar audio» y «Conectar MIDI».\n  Ctrl+C para cerrar.\n`);
});
