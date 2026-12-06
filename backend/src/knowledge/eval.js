import { chunkDocument } from "./chunk.js";
import {
  citationAccuracy,
  contextPrecision,
  contextRecall,
  faithfulness,
  lexicalScore,
  meanReciprocalRank,
  precisionAtK,
  recallAtK,
  tokenF1,
} from "./scoring.js";

const documentText = `
Page 1:
# Company overview

Nexora opened its Lahore office on 12 March 2024. The annual knowledge-base budget is 150000 PKR.
The support desk phone is 042-111-2024.

Page 2:
# Methodology

The methodology is a 12 week study with 40 participants and a control group.
Interviews happen every Monday. The primary metric is task completion rate.
Survey form A records satisfaction from 1 to 5.

Page 3:
# Results

Task completion rate was 86 percent. Reported errors fell from 14 to 3.
The lead author is Ayesha Khan. The review date is 2 November 2025.

Page 4:
# Out of scope

This document does not name the CEO of Microsoft and does not include weather forecasts.
`.trim();

const questions = [
  {
    id: "direct-date",
    question: "When did Nexora open its Lahore office?",
    gold: "Nexora opened its Lahore office on 12 March 2024.",
    relevantIncludes: ["12 March 2024"],
    goldPages: [1],
    expectMode: "knowledge",
  },
  {
    id: "number",
    question: "What is the annual knowledge-base budget?",
    gold: "The annual knowledge-base budget is 150000 PKR.",
    relevantIncludes: ["150000"],
    goldPages: [1],
    expectMode: "knowledge",
  },
  {
    id: "methodology",
    question: "What methodology does the study use?",
    gold: "The methodology is a 12 week study with 40 participants and a control group.",
    relevantIncludes: ["40 participants", "12 week"],
    goldPages: [2],
    expectMode: "knowledge",
  },
  {
    id: "multi-page",
    question: "Who led the study and what completion rate did they report?",
    gold: "The lead author is Ayesha Khan. Task completion rate was 86 percent.",
    relevantIncludes: ["Ayesha Khan", "86 percent"],
    goldPages: [3],
    expectMode: "knowledge",
  },
  {
    id: "table-like",
    question: "How many errors were reported at the end?",
    gold: "Reported errors fell from 14 to 3.",
    relevantIncludes: ["14 to 3"],
    goldPages: [3],
    expectMode: "knowledge",
  },
  {
    id: "exact-name",
    question: "What is the name of the lead author?",
    gold: "The lead author is Ayesha Khan.",
    relevantIncludes: ["Ayesha Khan"],
    goldPages: [3],
    expectMode: "knowledge",
  },
  {
    id: "missing",
    question: "Who is the current CEO of Microsoft?",
    gold: "",
    relevantIncludes: [],
    goldPages: [],
    expectMode: "general",
  },
  {
    id: "unrelated",
    question: "What is the weather in Tokyo tomorrow?",
    gold: "",
    relevantIncludes: [],
    goldPages: [],
    expectMode: "general",
  },
];

function retrieve(chunks, question, k) {
  return [...chunks]
    .map((chunk) => ({ chunk, score: lexicalScore(question, chunk.text) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

function extractiveAnswer(ranked, question) {
  const top = ranked.filter((row) => row.score >= 0.34).slice(0, 5);
  if (!top.length) return { mode: "general", answer: "", pages: [] };
  const picked = [];
  for (const row of top.slice(0, 3)) {
    const sentence = row.chunk.text
      .split(/(?<=[.!?])\s+/)
      .map((value) => ({ sentence: value.trim(), score: lexicalScore(question, value) }))
      .sort((a, b) => b.score - a.score)[0];
    if (sentence?.sentence) picked.push(sentence);
  }
  const denial = /\b(does not|doesn't|do not|not include|out of scope|not name|no information)\b/i;
  const usable = picked.filter((row) => !denial.test(row.sentence));
  if (!usable.length) return { mode: "general", answer: "", pages: [] };
  return {
    mode: "knowledge",
    answer: usable.map((row) => row.sentence).join(" "),
    pages: [...new Set(top.map((row) => row.chunk.page).filter(Boolean))],
  };
}

export function runOfflineEvaluation() {
  const { chunks, coverage } = chunkDocument(documentText, {
    chunkTokens: 120,
    overlapTokens: 30,
    minChunkTokens: 20,
  });
  const relevantIds = (includes) =>
    chunks.filter((chunk) => includes.every((needle) => chunk.text.includes(needle))).map((chunk) => chunk.id);

  const rows = questions.map((item) => {
    const ranked = retrieve(chunks, item.question, 8);
    const retrievedIds = ranked.map((row) => row.chunk.id);
    const relevant = item.relevantIncludes.length ? relevantIds(item.relevantIncludes) : [];
    const context = ranked.filter((row) => row.score >= 0.34).slice(0, 5);
    const contextIds = context.map((row) => row.chunk.id);
    const answer = extractiveAnswer(ranked, item.question);
    const contextText = context.map((row) => row.chunk.text).join("\n");
    return {
      id: item.id,
      expectMode: item.expectMode,
      mode: answer.mode,
      modeCorrect: answer.mode === item.expectMode,
      recallAt5: item.expectMode === "knowledge" ? recallAtK(relevant, retrievedIds, 5) : null,
      precisionAt5: item.expectMode === "knowledge" ? precisionAtK(relevant, retrievedIds, 5) : null,
      mrr: item.expectMode === "knowledge" ? meanReciprocalRank(relevant, retrievedIds) : null,
      contextPrecision: item.expectMode === "knowledge" ? contextPrecision(relevant, contextIds) : null,
      contextRecall: item.expectMode === "knowledge" ? contextRecall(relevant, contextIds) : null,
      faithfulness: answer.mode === "knowledge" ? faithfulness(answer.answer, contextText) : null,
      correctness: item.gold ? tokenF1(answer.answer, item.gold) : null,
      citationAccuracy: item.expectMode === "knowledge" ? citationAccuracy(answer.pages, item.goldPages) : null,
    };
  });

  function avg(key) {
    const values = rows.map((row) => row[key]).filter((value) => typeof value === "number");
    if (!values.length) return 0;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  return {
    kind: "offline-lexical-fixture",
    note: "This is not a live Pinecone or Groq accuracy claim. It checks chunk coverage and the lexical retrieval path on a labeled fixture.",
    chunkCount: chunks.length,
    coverage,
    cases: rows.length,
    modeAccuracy: rows.filter((row) => row.modeCorrect).length / rows.length,
    recallAt5: avg("recallAt5"),
    precisionAt5: avg("precisionAt5"),
    mrr: avg("mrr"),
    contextPrecision: avg("contextPrecision"),
    contextRecall: avg("contextRecall"),
    faithfulness: avg("faithfulness"),
    correctness: avg("correctness"),
    citationAccuracy: avg("citationAccuracy"),
    rows,
  };
}
