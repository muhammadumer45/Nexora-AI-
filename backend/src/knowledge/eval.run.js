import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runOfflineEvaluation } from "./eval.js";

const report = runOfflineEvaluation();
const percent = (value) => `${(value * 100).toFixed(1)}%`;
const lines = [
  "# Offline RAG evaluation",
  "",
  report.note,
  "",
  "This report does not claim 99.99% accuracy. Live accuracy depends on the uploaded documents, Pinecone embeddings, the reranker, and Groq.",
  "",
  `- Chunks: ${report.chunkCount}`,
  `- Chunk coverage: ${percent(report.coverage)}`,
  `- Mode accuracy (knowledge vs general): ${percent(report.modeAccuracy)}`,
  `- Recall@5: ${percent(report.recallAt5)}`,
  `- Precision@5: ${percent(report.precisionAt5)}`,
  `- MRR: ${report.mrr.toFixed(3)}`,
  `- Context precision: ${percent(report.contextPrecision)}`,
  `- Context recall: ${percent(report.contextRecall)}`,
  `- Faithfulness: ${percent(report.faithfulness)}`,
  `- Answer correctness (token F1): ${percent(report.correctness)}`,
  `- Citation accuracy: ${percent(report.citationAccuracy)}`,
  "",
  "| Case | Expected | Actual | Recall@5 | Faithfulness |",
  "| --- | --- | --- | --- | --- |",
  ...report.rows.map((row) => {
    const recall = row.recallAt5 == null ? "—" : percent(row.recallAt5);
    const faith = row.faithfulness == null ? "—" : percent(row.faithfulness);
    return `| ${row.id} | ${row.expectMode} | ${row.mode} | ${recall} | ${faith} |`;
  }),
  "",
];

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "eval");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "report.md"), lines.join("\n"), "utf8");
console.log(lines.join("\n"));
