# ogmios-ws-listener-guard

Zero-dependency WebSocket JSON-RPC listener-cleanup guard and local loopback conformance harness built by **MeshFrontLab**.

Designed to reproduce, prevent, and regression-test the `@cardano-ogmios/client` 7.0.0 disconnect listener-cleanup issue tracked in `alwaystrueio/devx-bounties#22`: when 8 concurrent `queryLedgerState/utxo` requests are interrupted by a socket disconnect, each request must settle exactly once and remove only its own `message` and `close` callbacks without disturbing unrelated socket listeners.

## Quick Start

```bash
npm test
```

## Conformance Cases Covered

1. **Normal replies (8 concurrent UTxO queries):** All 8 settle once; `message` and `close` listener counts return to exact baseline; unrelated listener remains registered.
2. **Mid-request abrupt disconnect:** All 8 reject promptly once; only request-owned listeners are removed; counts return to baseline; unrelated listener remains registered.
3. **Already-closed socket:** All 8 reject immediately once without attaching lingering listeners; counts remain at baseline.
4. **Repeated cycles:** Multiple consecutive connect/query/disconnect cycles confirm zero cumulative listener growth.

## License

MIT

## Post-Quantum Security & Cryptographic Agility (NIST FIPS 203/204)

This repository ships MeshFrontLab's zero-dependency Post-Quantum security module (`src/pq-security.mjs`) and a machine-readable CycloneDX 1.6 Cryptographic Bill of Materials ([cbom.json](cbom.json)):

- **HNDL Defense (NIST FIPS 203):** Native Node.js 24+ hybrid `X25519+ML-KEM-768` + `HKDF-SHA-256` + `AES-256-GCM` envelope encryption with AAD-bound suite headers and algorithm-downgrade rejection.
- **Hybrid Agile Attestations (NIST FIPS 204 + Hash-Based Fallback):** Dual-signed `Ed25519+ML-DSA-65` and zero-dependency `Ed25519+WOTS+-SHA256` envelopes with 32-byte `SHA3-256` `pqCommitment` anchors and payload-size budget guards.
- **Quantum-Readiness & CI Verification:** Deterministic `PASS / WARN / FAIL` scoring (Ogmios WebSocket transport TLS 1.3 X25519MLKEM768 readiness auditing, hybrid Ed25519+ML-DSA-65 / WOTS+-SHA256 telemetry co-signing, and X25519+ML-KEM-768 HNDL encryption) backed by automated round-trip, 1-bit tamper, downgrade, payload-budget, and `cbom.json` validation tests.
