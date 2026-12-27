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
