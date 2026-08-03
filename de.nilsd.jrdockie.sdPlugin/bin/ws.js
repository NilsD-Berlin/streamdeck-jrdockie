/*
 * Minimal WebSocket client (RFC 6455) over a raw TCP socket.
 *
 * Why this exists: Stream Deck ships Node 20, where the global WebSocket is
 * only available behind --experimental-websocket, and a plugin cannot add
 * node flags to its own launch. Writing the client keeps the plugin working
 * on any Node version without flags or dependencies.
 *
 * Supports what obs-websocket and the Stream Deck software actually use:
 * text frames, fragmentation, ping/pong, close. No extensions, no TLS.
 */
"use strict";

const net    = require("net");
const crypto = require("crypto");

function encodeFrame(payload, opcode) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 0x80 | 127;
    header.writeUInt32BE(Math.floor(len / 4294967296), 2);
    header.writeUInt32BE(len >>> 0, 6);
  }
  header[0] = 0x80 | opcode;                    // FIN + opcode
  const mask = crypto.randomBytes(4);           // clients must mask
  const body = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) body[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, body]);
}

function decodeFrame(buf) {
  if (buf.length < 2) return null;
  const fin    = (buf[0] & 0x80) !== 0;
  const opcode =  buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f, off = 2;

  if (len === 126) {
    if (buf.length < off + 2) return null;
    len = buf.readUInt16BE(off); off += 2;
  } else if (len === 127) {
    if (buf.length < off + 8) return null;
    len = buf.readUInt32BE(off) * 4294967296 + buf.readUInt32BE(off + 4);
    off += 8;
  }

  let key = null;
  if (masked) {
    if (buf.length < off + 4) return null;
    key = buf.subarray(off, off + 4); off += 4;
  }
  if (buf.length < off + len) return null;

  let payload = buf.subarray(off, off + len);
  if (key) {
    const p = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) p[i] = payload[i] ^ key[i & 3];
    payload = p;
  }
  return { fin, opcode, payload, rest: buf.subarray(off + len) };
}

/* Returns an object with .send(text), .close() and the handlers
   onopen / onmessage / onclose / onerror, mirroring the browser API
   closely enough that the rest of the plugin reads the same. */
function connect(url) {
  const u = new URL(url);
  const api = {
    onopen: null, onmessage: null, onclose: null, onerror: null,
    readyState: 0,
    send(text) {
      if (api.readyState === 1) sock.write(encodeFrame(Buffer.from(text, "utf8"), 0x1));
    },
    close() {
      if (api.readyState === 3) return;
      api.readyState = 3;
      try { sock.write(encodeFrame(Buffer.alloc(0), 0x8)); sock.end(); } catch (e) {}
    }
  };

  let buf = Buffer.alloc(0), handshaken = false;
  let fragOp = 0, fragParts = [];
  let done = false;
  const finish = () => {
    if (done) return;
    done = true; api.readyState = 3;
    if (api.onclose) api.onclose();
  };

  const sock = net.connect({ host: u.hostname, port: +(u.port || 80) });
  sock.setNoDelay(true);

  sock.on("connect", () => {
    const key = crypto.randomBytes(16).toString("base64");
    sock.write(
      "GET " + (u.pathname || "/") + (u.search || "") + " HTTP/1.1\r\n" +
      "Host: " + u.host + "\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      "Sec-WebSocket-Key: " + key + "\r\n" +
      "Sec-WebSocket-Version: 13\r\n\r\n");
  });

  sock.on("data", chunk => {
    buf = Buffer.concat([buf, chunk]);

    if (!handshaken) {
      const idx = buf.indexOf("\r\n\r\n");
      if (idx < 0) return;
      const head = buf.subarray(0, idx).toString("latin1");
      buf = buf.subarray(idx + 4);
      if (!/^HTTP\/1\.1 101/i.test(head)) {
        if (api.onerror) api.onerror(new Error("Handshake rejected"));
        api.close(); finish(); return;
      }
      handshaken = true; api.readyState = 1;
      if (api.onopen) api.onopen();
    }

    let f;
    while ((f = decodeFrame(buf))) {
      buf = f.rest;

      if (f.opcode === 0x8) { api.close(); finish(); return; }
      if (f.opcode === 0x9) { sock.write(encodeFrame(f.payload, 0xA)); continue; }
      if (f.opcode === 0xA) continue;

      if (f.opcode === 0x0) fragParts.push(f.payload);          // continuation
      else { fragOp = f.opcode; fragParts = [f.payload]; }

      if (!f.fin) continue;
      const data = Buffer.concat(fragParts);
      fragParts = [];
      if (fragOp === 0x1 && api.onmessage) api.onmessage({ data: data.toString("utf8") });
    }
  });

  sock.on("error", err => { if (api.onerror) api.onerror(err); });
  sock.on("close", finish);

  return api;
}

module.exports = { connect };
