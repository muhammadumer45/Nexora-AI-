import assert from "node:assert/strict";
import test from "node:test";
import { chunkDocument, estimateTokens, validateCoverage } from "./chunk.js";
import { parseChunkText, wrapChunkText } from "./metadata.js";
import {
  assessEvidence,
  buildSearchQueries,
  citationAccuracy,
  contextPrecision,
  contextRecall,
  expandNeighbors,
  faithfulness,
  fuseHits,
  meanReciprocalRank,
  precisionAtK,
  recallAtK,
  tokenF1,
} from "./scoring.js";

const handbook = `
Page 1:
# Overview

Nexora handbook. The project started on 12 March 2024. The budget is 150000 PKR.

Page 2:
# Methodology

The methodology uses a 12 week study with 40 participants and a control group.
Data is collected every Monday. The primary metric is task completion rate.

## Instruments

Survey form A records satisfaction from 1 to 5. Survey form B records errors.

Page 3:
# Results

Task completion rate was 86 percent. Errors fell from 14 to 3. The lead author is Ayesha Khan.

| Metric | Value |
| Completion | 86% |
| Errors | 3 |

Page 4:
# Limitations

The study does not include financial forecasts for 2026. Weather data is out of scope.
`.trim();

test("token chunker covers every section without tiny fragments", () => {
  const result = chunkDocument(handbook, { chunkTokens: 80, overlapTokens: 20, minChunkTokens: 30 });
  assert.ok(result.chunks.length >= 3);
  assert.ok(result.coverage >= 0.98, `coverage ${result.coverage} missing ${result.missing.join(" | ")}`);
  const blob = result.chunks.map((c) => c.text).join("\n");
  for (const fact of ["12 March 2024", "150000", "40 participants", "Ayesha Khan", "86 percent", "Survey form A"]) {
    assert.ok(blob.includes(fact), `missing fact ${fact}`);
  }
  const sectionCounts = new Map();
  for (const chunk of result.chunks) {
    const key = `${chunk.page}|${chunk.sectionHeading}`;
    sectionCounts.set(key, (sectionCounts.get(key) || 0) + 1);
  }
  const tinySplits = result.chunks.filter(
    (chunk) => chunk.tokenCount < 30 && sectionCounts.get(`${chunk.page}|${chunk.sectionHeading}`) > 1,
  );
  assert.equal(tinySplits.length, 0);
  assert.ok(result.chunks.some((c) => c.page === 3 && /Ayesha Khan/.test(c.text)));
  assert.ok(result.chunks.some((c) => /Methodology/i.test(c.sectionHeading) || /Methodology/.test(c.text)));
});

test("overlap keeps the tail of the previous window", () => {
  const paragraph = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
  const result = chunkDocument(paragraph, { chunkTokens: 80, overlapTokens: 20, minChunkTokens: 20 });
  assert.ok(result.chunks.length > 2);
  const firstTail = result.chunks[0].text.split(/\s+/).slice(-5);
  assert.ok(firstTail.some((word) => result.chunks[1].text.includes(word)));
});

test("heading-only lines are kept and the last paragraph is still chunked", () => {
  const sections = ["# Objectives\n\nIncrease retention by coaching the sales team."];
  sections.push("# Deliverables\n");
  sections.push("# Timeline\n\nPhase one ends in June after the pilot review.");
  const pages = [
    `Page 1:\n${sections.join("\n")}`,
    ...Array.from({ length: 30 }, (_, i) => {
      return `Page ${i + 2}:\nUnique fact ${i} about the Nexora handbook stays in the extracted text.`;
    }),
  ];
  const text = pages.join("\n\n");
  const result = chunkDocument(text, { chunkTokens: 70, overlapTokens: 16, minChunkTokens: 8 });
  const blob = result.chunks.map((chunk) => chunk.text).join("\n");
  assert.ok(blob.includes("Deliverables"), "heading-only section was dropped");
  assert.ok(blob.includes("Increase retention"));
  assert.ok(blob.includes("Phase one ends in June"));
  assert.ok(blob.includes("Unique fact 0"));
  assert.ok(blob.includes("Unique fact 29"));
  assert.ok(result.chunks.length > 10, `expected many chunks, got ${result.chunks.length}`);
  assert.ok(result.coverage >= 0.9, `coverage ${result.coverage}`);
  assert.ok(result.chunks.every((chunk) => chunk.id && Number.isInteger(chunk.index)));
});

test("coverage check catches a dropped section", () => {
  const result = chunkDocument(handbook);
  const dropped = result.chunks.filter((c) => !/Ayesha Khan/.test(c.text));
  const check = validateCoverage(handbook, dropped);
  assert.ok(check.coverage < 0.98);
});

test("metadata header round-trips and stays out of the answer text", () => {
  const wrapped = wrapChunkText(
    {
      documentId: "doc-1",
      fileName: "handbook.pdf",
      page: 3,
      index: 4,
      sectionHeading: "Results",
      uploadedAt: "2026-12-02T00:00:00.000Z",
    },
    "Task completion rate was 86 percent.",
  );
  const parsed = parseChunkText(wrapped);
  assert.equal(parsed.documentId, "doc-1");
  assert.equal(parsed.fileName, "handbook.pdf");
  assert.equal(parsed.page, 3);
  assert.equal(parsed.index, 4);
  assert.equal(parsed.sectionHeading, "Results");
  assert.equal(parsed.text, "Task completion rate was 86 percent.");
  assert.ok(!parsed.text.includes("[[kb]]"));
});

test("hybrid fusion and evidence do not accept a weak first hit as sufficient", () => {
  const dense = [[{ id: "a_0", text: "unrelated gardening tips for tomatoes", score: 0.1, index: 0, documentId: "a" }]];
  const fused = fuseHits(dense, [], "Who is the lead author?");
  const evidence = assessEvidence("Who is the lead author?", fused, { semanticFloor: 0.18, rerankFloor: 0.12 });
  assert.equal(evidence.sufficient, false);

  const strong = fuseHits(
    [[{ id: "a_1", text: "The lead author is Ayesha Khan.", score: 0.42, index: 1, documentId: "a", page: 3 }]],
    [],
    "Who is the lead author?",
  );
  const good = assessEvidence("Who is the lead author?", strong, { semanticFloor: 0.18, rerankFloor: 0.12 });
  assert.equal(good.sufficient, true);
});

test("neighbor expansion stays inside the document and skips duplicates", () => {
  const primary = [{ id: "doc_2", documentId: "doc", index: 2, page: 2, text: "primary chunk about methodology", score: 0.5 }];
  const pool = [
    { id: "doc_1", documentId: "doc", index: 1, page: 2, text: "previous methodology setup", score: 0.2 },
    primary[0],
    { id: "doc_3", documentId: "doc", index: 3, page: 3, text: "next results chunk", score: 0.2 },
    { id: "other_2", documentId: "other", index: 2, page: 2, text: "different document", score: 0.9 },
  ];
  const context = expandNeighbors(primary, pool, 5);
  const ids = context.map((c) => c.id);
  assert.ok(ids.includes("doc_1"));
  assert.ok(ids.includes("doc_3"));
  assert.ok(!ids.includes("other_2"));
});

test("search queries keep the question and a keyword variant", () => {
  const queries = buildSearchQueries("What is the budget in PKR?", "What is the budget in PKR?");
  assert.ok(queries.length >= 1);
  assert.ok(queries.some((q) => /budget/i.test(q)));
});

test("estimateTokens grows with words", () => {
  assert.ok(estimateTokens("one two three four five") >= 5);
  assert.ok(estimateTokens("one two three four five six seven eight nine ten") > estimateTokens("one two"));
});

test("ranking metrics and faithfulness", () => {
  assert.equal(recallAtK(["a", "b"], ["a", "c", "b"], 2), 0.5);
  assert.equal(precisionAtK(["a", "b"], ["a", "c", "b"], 2), 0.5);
  assert.equal(meanReciprocalRank(["b"], ["a", "b"]), 0.5);
  assert.equal(contextPrecision(["a"], ["a", "c"]), 0.5);
  assert.equal(contextRecall(["a", "b"], ["a"]), 0.5);
  assert.ok(tokenF1("The lead author is Ayesha Khan", "Ayesha Khan is the lead author") > 0.6);
  assert.ok(faithfulness("Ayesha Khan wrote the study", "The lead author is Ayesha Khan") >= 0.5);
  assert.ok(faithfulness("The budget is 999999 dollars", "The budget is 150000 PKR") < 0.8);
  assert.equal(citationAccuracy([3], [3, 4]), 1);
  assert.equal(citationAccuracy([9], [3]), 0);
});
