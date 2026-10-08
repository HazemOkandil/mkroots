// A tiny local mail server for tests. It listens on 127.0.0.1 only, answers just enough SMTP for DentFlow's plain
// (smtp_secure 'none') sender, and keeps every message it receives as raw text. Nothing ever leaves this computer.
import net from 'node:net';

export async function startFakeSmtp() {
  const messages = [];
  const sockets = new Set();
  const server = net.createServer((s) => {
    sockets.add(s); s.on('close', () => sockets.delete(s)); s.on('error', () => {});
    s.setEncoding('utf8');
    let buf = '', inData = false, data = '';
    const say = (l) => { if (!s.destroyed) s.write(l + '\r\n'); };
    say('220 fake-smtp ready');
    s.on('data', (d) => {
      buf += d;
      for (;;) {
        if (inData) {
          const end = buf.indexOf('\r\n.\r\n');
          if (end === -1) { data += buf; buf = ''; return; }
          data += buf.slice(0, end); buf = buf.slice(end + 5); inData = false;
          messages.push(data); data = ''; say('250 OK queued');
          continue;
        }
        const i = buf.indexOf('\r\n'); if (i === -1) return;
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO' || cmd === 'HELO') say('250 fake-smtp');
        else if (cmd === 'MAIL' || cmd === 'RCPT' || cmd === 'RSET' || cmd === 'NOOP') say('250 OK');
        else if (cmd === 'DATA') { inData = true; data = ''; say('354 go ahead'); }
        else if (cmd === 'QUIT') { say('221 bye'); s.end(); return; }
        else say('502 not implemented');
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: server.address().port,
    messages,
    close: () => new Promise((r) => { for (const s of sockets) s.destroy(); server.close(() => r()); }),
  };
}

// The text body of a message DentFlow sent (it is base64, UTF-8).
export function decodeBody(raw) {
  const i = raw.indexOf('\r\n\r\n');
  return Buffer.from(raw.slice(i + 4).replace(/\s+/g, ''), 'base64').toString('utf8');
}
