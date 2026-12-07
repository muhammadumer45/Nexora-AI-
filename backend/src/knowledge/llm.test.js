import assert from "node:assert/strict";
import test from "node:test";
import { isSmallTalk, labelAnswer } from "./llm.js";
import { decideVerification } from "./pinecone.js";
import { retrievalPlan } from "./scoring.js";

test("greetings are answered as conversation, not as a document lookup", () => {
  for (const question of ["Hi", "Hello!", "AOA", "Assalam o Alaikum", "thanks"]) {
    assert.equal(isSmallTalk(question), true, question);
  }
  assert.equal(isSmallTalk("What is the project budget?"), false);
});

test("answers are labeled by where the facts came from", () => {
  assert.match(labelAnswer("The budget is 150000 PKR.", "document"), /Source: Uploaded Document$/);
  const general = labelAnswer("Hello. How can I help?", "ai");
  assert.match(general, /Source: AI Knowledge$/);
  assert.doesNotMatch(general, /not found in the uploaded file/i);

  const missing = labelAnswer("The sky looks blue during the day.", "ai", { notInFile: true });
  assert.match(missing, /not found in the uploaded file/i);
  assert.match(missing, /Source: AI Knowledge$/);
  assert.doesNotMatch(missing, /Source: Uploaded Document/);
});

test("a successful sample verifies every upserted chunk", () => {
  assert.deepEqual(
    decideVerification({
      count: 12,
      found: 4,
      unsupported: false,
      sampleMatched: 3,
      sampleProbes: 3,
    }),
    { verified: 12, verification: "sampled" },
  );
  assert.deepEqual(
    decideVerification({
      count: 12,
      found: 12,
      unsupported: false,
      sampleMatched: 3,
      sampleProbes: 3,
    }),
    { verified: 12, verification: "full" },
  );
});

test("broad questions retrieve more than one chunk", () => {
  const brief = retrievalPlan("Who is the lead author?", { candidateK: 12, contextK: 5 });
  const broad = retrievalPlan("Summarize the whole document", { candidateK: 12, contextK: 5 });
  assert.ok(brief.contextK >= 6);
  assert.ok(broad.contextK > brief.contextK);
  assert.ok(broad.candidateK >= brief.candidateK);
});
