import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { createConnection } from "node:net";
import { decodeFrames } from "./loopback-ws-server.mjs";

export const WS_OPEN = 1;
export const WS_CLOSED = 3;

function encodeMaskedClientTextFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const mask = randomBytes(4);
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, 0x80 | len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i += 1) {
    masked[i] = payload[i] ^ mask[i % 4];
  }
  return Buffer.concat([header, mask, masked]);
}

export class LoopbackWebSocketClient extends EventEmitter {
  constructor(rawSocket) {
    super();
    this.rawSocket = rawSocket;
    this.readyState = WS_OPEN;
    this.rxBuffer = Buffer.alloc(0);

    rawSocket.on("data", (chunk) => {
      this.rxBuffer = Buffer.concat([this.rxBuffer, chunk]);
      const { messages, remaining } = decodeFrames(this.rxBuffer);
      this.rxBuffer = remaining;
      for (const msg of messages) {
        if (msg.type === "close") {
          this.readyState = WS_CLOSED;
          this.emit("close", 1000, "");
        } else if (msg.type === "text") {
          this.emit("message", msg.data);
        }
      }
    });

    rawSocket.on("close", () => {
      if (this.readyState !== WS_CLOSED) {
        this.readyState = WS_CLOSED;
        this.emit("close", 1006, "Socket closed");
      }
    });

    rawSocket.on("error", (err) => {
      this.emit("error", err);
    });
  }

  send(data) {
    if (this.readyState !== WS_OPEN) {
      throw new Error("WebSocket is not open");
    }
    this.rawSocket.write(encodeMaskedClientTextFrame(String(data)));
  }

  close() {
    if (this.readyState === WS_CLOSED) return;
    this.readyState = WS_CLOSED;
    this.rawSocket.destroy();
  }
}

export async function connectLoopbackSocket(url) {
  const parsed = new URL(url);
  const port = Number(parsed.port || 80);
  const host = parsed.hostname;
  const key = randomBytes(16).toString("base64");

  return new Promise((resolve, reject) => {
    const raw = createConnection({ host, port });
    let handshakeBuffer = "";

    const onError = (err) => {
      raw.destroy();
      reject(err);
    };

    raw.once("error", onError);
    raw.once("connect", () => {
      raw.write(
        [
          `GET ${parsed.pathname || "/"} HTTP/1.1`,
          `Host: ${host}:${port}`,
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Key: ${key}`,
          "Sec-WebSocket-Version: 13",
          "",
          "",
        ].join("\r\n")
      );
    });

    const onHandshakeData = (chunk) => {
      handshakeBuffer += chunk.toString("utf8");
      const endIdx = handshakeBuffer.indexOf("\r\n\r\n");
      if (endIdx === -1) return;

      raw.off("data", onHandshakeData);
      raw.off("error", onError);

      if (!handshakeBuffer.startsWith("HTTP/1.1 101")) {
        raw.destroy();
        reject(new Error("WebSocket handshake rejected"));
        return;
      }

      const client = new LoopbackWebSocketClient(raw);
      const leftover = Buffer.from(handshakeBuffer.slice(endIdx + 4), "utf8");
      if (leftover.length > 0) {
        raw.emit("data", leftover);
      }
      resolve(client);
    };

    raw.on("data", onHandshakeData);
  });
}

/**
 * Dispatch a JSON-RPC 2.0 query over a WebSocket client while guaranteeing:
 * 1. Exact-once settlement (resolve or reject).
 * 2. Prompt rejection if socket is already closed (zero listeners attached).
 * 3. Removal of ONLY request-owned `message` and `close` listeners on settlement.
 */
export function dispatchJsonRpcQuery(socket, request) {
  const { method, params = {}, id, timeoutMs = 5_000 } = request;

  if (socket.readyState !== WS_OPEN) {
    return Promise.reject(
      new Error(`Cannot dispatch ${method} (id=${String(id)}): socket is not open (state=${socket.readyState})`)
    );
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;

    const cleanup = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      socket.off("message", onMessage);
      socket.off("close", onClose);
    };

    const settleResolve = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const settleReject = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onMessage = (raw) => {
      let msg;
      try {
        msg = JSON.parse(typeof raw === "string" ? raw : raw.toString("utf8"));
      } catch {
        return;
      }
      if (msg.id !== id) return;
      if (msg.error) {
        settleReject(new Error(msg.error.message || JSON.stringify(msg.error)));
      } else {
        settleResolve(msg.result);
      }
    };

    const onClose = (code) => {
      settleReject(new Error(`Socket closed during ${method} (id=${String(id)}, code=${String(code)})`));
    };

    socket.on("message", onMessage);
    socket.on("close", onClose);

    timer = setTimeout(() => {
      settleReject(new Error(`Query ${method} (id=${String(id)}) timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    try {
      socket.send(JSON.stringify({ jsonrpc: "2.0", method, params, id }));
    } catch (err) {
      settleReject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}
