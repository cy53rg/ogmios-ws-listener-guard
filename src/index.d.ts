import type { EventEmitter } from "node:events";

export declare const WS_OPEN: 1;
export declare const WS_CLOSED: 3;

export interface LoopbackServerHandle {
  url: string;
  port: number;
  setMode(mode: "reply" | "drop-after", dropAfterFrames?: number): void;
  disconnectAll(): void;
  close(): Promise<void>;
}

export interface JsonRpcQueryRequest {
  method: string;
  params?: Record<string, unknown>;
  id: string | number;
  timeoutMs?: number;
}

export declare class LoopbackWebSocketClient extends EventEmitter {
  readyState: number;
  send(data: string): void;
  close(): void;
}

export declare function startLoopbackOgmiosServer(options?: {
  mode?: "reply" | "drop-after";
  dropAfterFrames?: number;
}): Promise<LoopbackServerHandle>;

export declare function connectLoopbackSocket(url: string): Promise<LoopbackWebSocketClient>;

export declare function dispatchJsonRpcQuery<T = unknown>(
  socket: LoopbackWebSocketClient,
  request: JsonRpcQueryRequest
): Promise<T>;
