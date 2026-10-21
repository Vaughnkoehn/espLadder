// Arduino OTA client (the protocol of espota.py / ArduinoOTA). No dependencies.
// 1. UDP "invitation" to the board (port 3232): command, our TCP port, file size, file MD5. The board answers OK, or AUTH <nonce> when it has a password.
// 2. With AUTH we answer "200 <cnonce> <md5(md5(password):nonce:cnonce)>" and wait for OK.
// 3. The board connects back to our TCP port and we stream the .bin; it answers OK when the image is written.
import dgram from 'node:dgram';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';

const md5 = (d) => crypto.createHash('md5').update(d).digest('hex');

export function espotaSend({ host, port = 3232, password = '', file, onLog = () => {}, timeoutMs = 15000 }) {
  return new Promise((resolve, reject) => {
    const data = fs.readFileSync(file);
    const size = data.length, fileMd5 = md5(data);
    const udp = dgram.createSocket('udp4');
    const server = net.createServer();
    let finished = false;
    const done = (err) => {
      if (finished) return;
      finished = true;
      try { udp.close(); } catch { /* closed */ }
      try { server.close(); } catch { /* closed */ }
      err ? reject(err instanceof Error ? err : new Error(String(err))) : resolve();
    };
    const fail = (m) => done(new Error(m));
    let invTimer = null, authSent = false;
    server.on('error', (e) => fail(`Could not listen for the board: ${e.message}`));
    server.listen(0, '0.0.0.0', () => {
      const localPort = server.address().port;
      const invite = Buffer.from(`0 ${localPort} ${size} ${fileMd5}\n`);
      let tries = 0;
      const send = () => {
        if (finished || authSent) return;
        if (++tries > 4) return fail(`No answer from ${host}:${port}. Check the address and that Arduino OTA is running on the board.`);
        udp.send(invite, port, host, (e) => { if (e) fail(`Could not send to ${host}: ${e.message}`); });
        invTimer = setTimeout(send, 2000);
      };
      udp.on('message', (msg) => {
        const t = msg.toString().trim();
        clearTimeout(invTimer);
        if (t === 'OK') { onLog('Board accepted the invitation, waiting for it to connect back...\n'); return; }
        if (t.startsWith('AUTH')) {
          if (!password) return fail('The board wants an OTA password.');
          const nonce = t.split(/\s+/)[1] || '';
          const cnonce = md5(`${host}${size}${fileMd5}${host}`);
          const result = md5(`${md5(password)}:${nonce}:${cnonce}`);
          authSent = true;
          onLog('Sending the password...\n');
          udp.send(Buffer.from(`200 ${cnonce} ${result}\n`), port, host);
          return;
        }
        if (t.startsWith('Authentication Failed')) return fail('Wrong OTA password.');
        const hint = /space|size/i.test(t) ? ' The update does not fit in the space the board has for new firmware, or that board has no update partition. A smaller image or one USB flash with a bigger partition is needed.'
          : /begin|ERR/i.test(t) ? ' The board refused to start the update (often a partition that is too small or has no update slot).' : '';
        fail(`The board refused the update: ${t.slice(0, 200)}.${hint}`);
      });
      udp.on('error', (e) => fail(`Network error: ${e.message}`));
      send();
      setTimeout(() => fail('The board did not connect back. A firewall on this computer may be blocking the incoming connection.'), timeoutMs + 30000).unref();
    });
    server.on('connection', (sock) => {
      onLog(`Sending ${size} bytes...\n`);
      let all = '', sent = 0, lastPct = -1;
      sock.on('data', (b) => {
        all += b.toString();
        if (/OK/.test(all.slice(-8)) && sent >= size) { onLog('The board wrote the image.\n'); sock.end(); done(); }
      });
      sock.on('error', (e) => fail(`Connection to the board failed: ${e.message}`));
      sock.on('close', () => { if (!finished) fail(sent >= size ? 'The board closed the connection without confirming the update.' : 'The board closed the connection early.'); });
      const CH = 1460;
      const pump = () => {
        while (sent < size) {
          const end = Math.min(size, sent + CH);
          const ok = sock.write(data.subarray(sent, end));
          sent = end;
          const pct = Math.floor((sent / size) * 10) * 10;
          if (pct !== lastPct) { lastPct = pct; onLog(`${pct}%\n`); }
          if (!ok) return sock.once('drain', pump);
        }
        onLog('Waiting for the board to confirm...\n');
      };
      pump();
    });
  });
}
