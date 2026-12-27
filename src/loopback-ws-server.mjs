import { createHash } from "node:crypto";
import { createServer } from "node:http";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

export function encodeTextFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

export function decodeFrames(buffer) {
  const messages = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const first = buffer[offset];
    const second = buffer[offset + 1];
    const opcode = first & 0x0f;
    const masked = (second & 0x80) !== 0;
    let payloadLen = second & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }

    const maskBytes = masked ? 4 : 0;
    if (cursor + maskBytes + payloadLen > buffer.length) break;

    let payload = buffer.subarray(cursor + maskBytes, cursor + maskBytes + payloadLen);
    if (masked) {
      const mask = buffer.subarray(cursor, cursor + 4);
      const unmasked = Buffer.alloc(payloadLen);
      for (let i = 0; i < payloadLen; i += 1) {
        unmasked[i] = payload[i] ^ mask[i % 4];
      }
      payload = unmasked;
    }

    offset = cursor + maskBytes + payloadLen;
    if (opcode === 0x01) {
      messages.push({ type: "text", data: payload.toString("utf8") });
    } else if (opcode === 0x08) {
      messages.push({ type: "close", data: "" });
    }
  }

  return { messages, remaining: buffer.subarray(offset) };
}

export async function startLoopbackOgmiosServer(options = {}) {
  let mode = options.mode ?? "reply";
  let dropAfterFrames = options.dropAfterFrames ?? 4;
  const activeSockets = new Set();

  const server = createServer((_req, res) => {
    res.writeHead(426, { "Content-Type": "text/plain" });
    res.end("Upgrade Required");
  });

  server.on("upgrade", (req, socket) => {
    const key = req.headers["sec-websocket-key"];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = createHash("sha1")
      .update(key + WS_GUID)
      .digest("base64");

    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${accept}`,
        "",
        "",
      ].join("\r\n")
    );

    activeSockets.add(socket);
    let rxBuffer = Buffer.alloc(0);
    let seenFrames = 0;

    socket.on("data", (chunk) => {
      rxBuffer = Buffer.concat([rxBuffer, chunk]);
      const { messages, remaining } = decodeFrames(rxBuffer);
      rxBuffer = remaining;

      for (const frame of messages) {
        if (frame.type === "close") {
          socket.end();
          return;
        }
        seenFrames += 1;
        if (mode === "drop-after" && seenFrames >= dropAfterFrames) {
          socket.destroy();
          return;
        }
        if (mode === "reply") {
          const parsed = JSON.parse(frame.data);
          const reply = JSON.stringify({
            jsonrpc: "2.0",
            method: parsed.method,
            result: [{ transaction: { id: `tx_${parsed.id}` }, index: 0, value: { ada: { lovelace: 2000000 } } }],
            id: parsed.id,
          });
          socket.write(encodeTextFrame(reply));
        }
      }
    });

    socket.on("close", () => {
      activeSockets.delete(socket);
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  return {
    url: `ws://127.0.0.1:${port}`,
    port,
    setMode(nextMode, nextDropAfter = 4) {
      mode = nextMode;
      dropAfterFrames = nextDropAfter;
    },
    disconnectAll() {
      for (const s of activeSockets) {
        s.destroy();
      }
      activeSockets.clear();
    },
    async close() {
      for (const s of activeSockets) {
        s.destroy();
      }
      activeSockets.clear();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
