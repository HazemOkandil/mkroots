// A tiny stand-in for Cloudflare Access in front of a test DentFlow (spec 17.19 "Access expiry", 17.21 browser pass).
// startExpiryProxy(targetBase) -> { base, port, expire(), restore(), close() }
// Until expire() every request is passed through to the demo server unchanged (the Host header too, so DentFlow's same-origin
// write check sees the proxy's own address on both sides). After expire() every /api/* request is answered
// 302 Location: https://login.example/ (what Access does when its sign-in has run out); the page files still pass, as a browser
// that already has the app open would have them. restore() stands for "signed in again in another tab".
// It listens on 127.0.0.1 only, on a free port (never 8080), and only forwards to a 127.0.0.1 target.
import http from 'node:http';

export const LOGIN_URL = 'https://login.example/';

const listen = (server) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(server.address().port); });
});

export async function startExpiryProxy(targetBase) {
  const target = new URL(targetBase);
  if (target.hostname !== '127.0.0.1') throw new Error(`The expiry proxy only forwards to 127.0.0.1 (got ${target.hostname}).`);
  if (Number(target.port) === 8080) throw new Error('The expiry proxy never forwards to port 8080 (the live port).');
  let expired = false;
  const sockets = new Set();
  const agent = new http.Agent({ keepAlive: true });
  const server = http.createServer((req, res) => {
    if (expired && req.url.startsWith('/api/')) {
      req.resume(); // the body (an upload, say) is read and dropped
      res.writeHead(302, { Location: LOGIN_URL, 'Cache-Control': 'no-store', 'Content-Length': '0' });
      return res.end();
    }
    const up = http.request({ host: target.hostname, port: target.port, method: req.method, path: req.url, headers: req.headers, agent }, (ur) => {
      res.writeHead(ur.statusCode, ur.headers); ur.pipe(res);
    });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' }); res.end('proxy: the demo server did not answer'); });
    req.pipe(up);
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  let port = await listen(server);
  while (port === 8080) { await new Promise((r) => server.close(r)); port = await listen(server); }
  return {
    base: `http://127.0.0.1:${port}`, port,
    expire() { expired = true; },
    restore() { expired = false; },
    get expired() { return expired; },
    close: () => new Promise((resolve) => { for (const s of sockets) s.destroy(); agent.destroy(); server.close(() => resolve()); }),
  };
}
