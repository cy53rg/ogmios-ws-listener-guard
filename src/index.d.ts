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

export interface PqCapabilities {
  nodeVersion: string;
  opensslVersion: string;
  nativeMlKem768: boolean;
  nativeMlDsa65: boolean;
  nativeSlhDsa: boolean;
  wotsSha256: true;
}

export interface PqPayloadBudgetResult {
  bytes: number;
  fitsCookie: boolean;
  fitsHttpHeader: boolean;
  fitsCardanoTx: boolean;
  withinBudget: boolean;
}

export interface PqReadinessReport {
  address: string | null;
  chain: string;
  score: number;
  pqReadiness: "PASS" | "WARN" | "FAIL";
  findings: Array<{ severity: "warn" | "error"; code: string; message: string }>;
  recommendations: string[];
  milestones: Record<string, unknown>;
}

export declare function detectPqCapabilities(): PqCapabilities;
export declare function generateWotsKeyPair(seed?: Buffer): Record<string, unknown>;
export declare function signWots(message: Buffer | string, keyPair: Record<string, unknown>): Record<string, unknown>;
export declare function verifyWots(message: Buffer | string, sigObj: Record<string, unknown>): boolean;
export declare function generateHybridSigningKeys(): Record<string, unknown>;
export declare function signHybridWotsReceipt(payload: unknown, edPrivateKey: unknown, wotsKeyPair: Record<string, unknown>): Record<string, unknown>;
export declare function verifyHybridWotsReceipt(signed: Record<string, unknown>, edPublicKey: unknown, expectedWotsPublicKey?: string): boolean;
export declare function signHybridMlDsaReceipt(payload: unknown, edPrivateKey: unknown, mlDsaPrivateKey: unknown): Record<string, unknown>;
export declare function verifyHybridMlDsaReceipt(signed: Record<string, unknown>, edPublicKey: unknown, mlDsaPublicKey: unknown): boolean;
export declare function encryptHybridHndl(plaintext: Buffer | string, recipientX25519Pub: unknown, recipientMlKemPub: unknown): Record<string, unknown>;
export declare function decryptHybridHndl(envelope: Record<string, unknown>, recipientX25519Priv: unknown, recipientMlKemPriv: unknown): Buffer;
export declare function evaluatePqReadiness(input?: Record<string, unknown>): PqReadinessReport;
export declare function checkPqPayloadBudget(envelope: unknown, maxBytes?: number): PqPayloadBudgetResult;
