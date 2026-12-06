import assert from "node:assert/strict";
import test from "node:test";
import { runOfflineEvaluation } from "./eval.js";

test("offline fixture separates document questions from general questions", () => {
  const report = runOfflineEvaluation();
  assert.equal(report.kind, "offline-lexical-fixture");
  assert.ok(report.coverage >= 0.98);
  assert.ok(report.modeAccuracy >= 0.75, JSON.stringify(report.rows, null, 2));
  assert.ok(report.recallAt5 >= 0.5);
  assert.ok(report.faithfulness >= 0.5);
  const missing = report.rows.find((row) => row.id === "missing");
  assert.equal(missing.mode, "general");
});
