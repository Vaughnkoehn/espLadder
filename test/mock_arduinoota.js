// A pretend ArduinoOTA board (UDP invitation, optional password, TCP image). Used by test/run.js and for trying the editor without hardware.
import dgram from 'node:dgram';
import net from 'node:net';
import crypto from 'node:crypto';
const md5 = (d) => crypto.createHash('md5').update(d).digest('hex');
export function startMockOta({ port = 3232, password = '', host = '127.0.0.1' } = {}) {
  const udp = dgram.createSocket('udp4');
  const out = { received: null, ok: false, close: () => { udp.close(); } };
  let pending = null;
  udp.on('message', (msg, rinfo) => {
    const t = msg.toString().trim().split(/\s+/);
    if (t[0] === '0') {
      pending = { tcpPort: +t[1], size: +t[2], md5: t[3], rinfo, nonce: md5(String(Math.random())) };
      if (password) udp.send(Buffer.from(`AUTH ${pending.nonce}`), rinfo.port, rinfo.address);
      else { udp.send(Buffer.from('OK'), rinfo.port, rinfo.address); connectBack(); }
    } else if (t[0] === '200' && pending) {
      const want = md5(`${md5(password)}:${pending.nonce}:${t[1]}`);
      if (t[2] === want) { udp.send(Buffer.from('OK'), rinfo.port, rinfo.address); connectBack(); }
      else udp.send(Buffer.from('Authentication Failed'), rinfo.port, rinfo.address);
    }
  });
  function connectBack() {
    const p = pending; const chunks = []; let got = 0;
    const s = net.connect(p.tcpPort, p.rinfo.address, () => {});
    s.on('data', (b) => {
      chunks.push(b); got += b.length;
      s.write(String(b.length));
      if (got >= p.size) {
        const all = Buffer.concat(chunks);
        out.received = all; out.ok = md5(all) === p.md5;
        s.write(out.ok ? 'OK' : 'ERR'); s.end();
      }
    });
  }
  udp.bind(port, host);
  return out;
}
if (process.argv[1] && process.argv[1].endsWith('mock_arduinoota.js')) { startMockOta({ password: process.env.OTA_PW || '' }); console.log('Mock Arduino OTA board on UDP 3232 (address 127.0.0.1)'); }
