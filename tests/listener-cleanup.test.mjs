import assert from "node:assert/strict";
import test from "node:test";
import {
  connectLoopbackSocket,
  dispatchJsonRpcQuery,
  startLoopbackOgmiosServer,
} from "../src/index.mjs";

function snapshotCounts(socket) {
  return {
    message: socket.listenerCount("message"),
    close: socket.listenerCount("close"),
  };
}

test("8 concurrent UTxO queries clean up listeners on normal replies, mid-request disconnect, already-closed socket, and repeated cycles", async () => {
  const server = await startLoopbackOgmiosServer({ mode: "reply" });

  try {
    for (let cycle = 1; cycle <= 3; cycle += 1) {
      // Case 1: Normal replies for 8 concurrent queries
      server.setMode("reply");
      const sockReply = await connectLoopbackSocket(server.url);
      let unrelatedMessages = 0;
      let unrelatedCloses = 0;
      const unrelatedMessageListener = () => {
        unrelatedMessages += 1;
      };
      const unrelatedCloseListener = () => {
        unrelatedCloses += 1;
      };
      sockReply.on("message", unrelatedMessageListener);
      sockReply.on("close", unrelatedCloseListener);

      const baselineReply = snapshotCounts(sockReply);
      assert.equal(baselineReply.message, 1);
      assert.equal(baselineReply.close, 1);

      const replySettlements = new Array(8).fill(0);
      const replyPromises = Array.from({ length: 8 }, (_, idx) =>
        dispatchJsonRpcQuery(sockReply, {
          method: "queryLedgerState/utxo",
          params: { addresses: [`addr_test1_cycle_${cycle}_${idx}`] },
          id: `reply_${cycle}_${idx}`,
        }).then((res) => {
          replySettlements[idx] += 1;
          return res;
        })
      );

      const results = await Promise.all(replyPromises);
      assert.equal(results.length, 8);
      assert.deepEqual(replySettlements, [1, 1, 1, 1, 1, 1, 1, 1]);
      assert.deepEqual(snapshotCounts(sockReply), baselineReply);
      assert.ok(sockReply.listeners("message").includes(unrelatedMessageListener));
      assert.ok(sockReply.listeners("close").includes(unrelatedCloseListener));
      assert.equal(unrelatedMessages, 8);
      sockReply.close();

      // Case 2: Mid-request abrupt disconnect across 8 concurrent queries
      server.setMode("drop-after", 4);
      const sockDrop = await connectLoopbackSocket(server.url);
      const keepMsg = () => {};
      const keepClose = () => {
        unrelatedCloses += 1;
      };
      sockDrop.on("message", keepMsg);
      sockDrop.on("close", keepClose);

      const baselineDrop = snapshotCounts(sockDrop);
      assert.equal(baselineDrop.message, 1);
      assert.equal(baselineDrop.close, 1);

      const dropSettlements = new Array(8).fill(0);
      const dropOutcomes = await Promise.allSettled(
        Array.from({ length: 8 }, (_, idx) =>
          dispatchJsonRpcQuery(sockDrop, {
            method: "queryLedgerState/utxo",
            params: { addresses: [`addr_test1_drop_${cycle}_${idx}`] },
            id: `drop_${cycle}_${idx}`,
          }).finally(() => {
            dropSettlements[idx] += 1;
          })
        )
      );

      assert.equal(dropOutcomes.filter((o) => o.status === "rejected").length, 8);
      assert.deepEqual(dropSettlements, [1, 1, 1, 1, 1, 1, 1, 1]);
      assert.deepEqual(snapshotCounts(sockDrop), baselineDrop);
      assert.ok(sockDrop.listeners("message").includes(keepMsg));
      assert.ok(sockDrop.listeners("close").includes(keepClose));

      // Case 3: Queries dispatched on an already-closed socket
      const closedOutcomes = await Promise.allSettled(
        Array.from({ length: 8 }, (_, idx) =>
          dispatchJsonRpcQuery(sockDrop, {
            method: "queryLedgerState/utxo",
            params: { addresses: [`addr_test1_closed_${cycle}_${idx}`] },
            id: `closed_${cycle}_${idx}`,
          })
        )
      );

      assert.equal(closedOutcomes.filter((o) => o.status === "rejected").length, 8);
      assert.deepEqual(snapshotCounts(sockDrop), baselineDrop);
      assert.ok(sockDrop.listeners("message").includes(keepMsg));
      assert.ok(sockDrop.listeners("close").includes(keepClose));
      assert.ok(unrelatedCloses >= 1);
    }
  } finally {
    await server.close();
  }
});
