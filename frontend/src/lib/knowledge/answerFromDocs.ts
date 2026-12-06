import { isCorruptDocumentText } from "./parseDocument";
import type { KnowledgeAnswer, StoredKnowledgeDoc } from "./types";

type Hit = { docName: string; text: string; score: number };

const STOP = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "to",
  "in",
  "on",
  "for",
  "is",
  "are",
  "was",
  "were",
  "be",
  "by",
  "with",
  "as",
  "at",
  "from",
  "that",
  "this",
  "it",
  "its",
  "we",
  "our",
  "you",
  "your",
  "what",
  "when",
  "where",
  "which",
  "who",
  "how",
  "why",
  "can",
  "could",
  "should",
  "would",
  "do",
  "does",
  "did",
  "please",
  "tell",
  "about",
  "me",
  "any",
  "some",
  "give",
  "explain",
  "name",
  "ki",
  "ka",
  "ke",
  "ko",
  "se",
  "hai",
  "hain",
  "kya",
  "kon",
  "kab",
  "kyun",
  "kaise",
  "batao",
  "bata",
  "jawab",
]);

/** Words that must appear in evidence if present in the question. */
const REQUIRED_RELATION = [
  "father",
  "mother",
  "dad",
  "mom",
  "wife",
  "husband",
  "son",
  "daughter",
  "brother",
  "sister",
  "parent",
  "parents",
  "age",
  "phone",
  "email",
  "address",
  "cnic",
  "salary",
  "birthday",
];

const INTENT = {
  summary: /summar|overview|topic|title|subject|about\s+project|overall|introduce|introduction|kis\s+baar/,
  list: /\blist\b|points|steps|features|items|bullet|enumerate|kitne|outline/,
  how: /\bhow\b|process|procedure|workflow|kaise|tarika/,
  why: /\bwhy\b|reason|kyun|wajah/,
  who: /\bwho\b|supervisor|supervised|advisor|author|student|teacher|sir|mam|owner|team\s+member|kon|name\s+of/,
  when: /\bwhen\b|deadline|date|timeline|schedule|kab/,
  where: /\bwhere\b|location|city|kahan/,
  fact: /\bname\b|\bwhat\s+is\b|\bwhich\b|marks?|criteria|price|rate|cost/,
} as const;

const NO_ANSWER =
  "I don't have this answer in your uploaded documents.";

function normalizeQuestion(raw: string): string {
  return raw
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\bis(the|this|that|a|an)\b/gi, "is $1")
    .replace(/\bwhatis\b/gi, "what is")
    .replace(/\bwhati?sthe\b/gi, "what is the")
    .replace(/\s+/g, " ");
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff\s.-]/gi, " ")
    .split(/[\s./_-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !STOP.has(t));
}

function expandTokens(tokens: string[]): string[] {
  const extra: string[] = [];
  for (const t of tokens) {
    if (t.startsWith("supervis")) {
      extra.push("supervised", "supervisor", "advisor", "guide", "dr", "sir");
    }
    if (t.startsWith("project")) extra.push("fyp", "title", "topic", "system", "nexora");
    if (t.startsWith("topic") || t.startsWith("title")) {
      extra.push("project", "subject", "nexora");
    }
    if (t.startsWith("student") || t.startsWith("member")) {
      extra.push("group", "team", "submitted", "presented");
    }
    if (t.startsWith("evaluat")) extra.push("marks", "rubric", "criteria");
  }
  return [...new Set([...tokens, ...extra])];
}

function scoreText(questionTokens: string[], text: string): number {
  const hay = text.toLowerCase();
  const textTokens = tokenize(text);
  const set = new Set(textTokens);
  if (!questionTokens.length) return Math.min(1.5, textTokens.length / 50);

  let score = 0;
  for (const token of questionTokens) {
    if (set.has(token)) score += 3.5;
    else if (hay.includes(token)) score += 1.8;
    else {
      for (const ct of set) {
        if (
          (token.length >= 4 && ct.startsWith(token.slice(0, 4))) ||
          (ct.length >= 4 && token.startsWith(ct.slice(0, 4)))
        ) {
          score += 1;
          break;
        }
      }
    }
  }
  const lengthPenalty = Math.sqrt(Math.max(text.length, 40) / 120);
  return score / lengthPenalty;
}

function tokenCoverage(tokens: string[], text: string): number {
  if (!tokens.length) return 0;
  const hay = text.toLowerCase();
  const hit = tokens.filter((t) => hay.includes(t)).length;
  return hit / tokens.length;
}

function missingRequiredRelations(question: string, evidence: string): string[] {
  const q = question.toLowerCase();
  const hay = evidence.toLowerCase();
  return REQUIRED_RELATION.filter((word) => q.includes(word) && !hay.includes(word));
}

function detectIntent(q: string): keyof typeof INTENT | "general" {
  const lower = q.toLowerCase();
  for (const [key, re] of Object.entries(INTENT) as Array<[keyof typeof INTENT, RegExp]>) {
    if (re.test(lower)) return key;
  }
  return "general";
}

/** Protect titles + short initials so "Dr. Ch. Usman" is not cut at periods. */
function protectTitles(text: string): string {
  return text
    .replace(/\b(Dr|Mr|Mrs|Ms|Prof|Sr|Jr)\./gi, (_, title: string) => `${title}·`)
    .replace(/\b([A-Z][a-z]{0,3})\.(?=\s+[A-Z])/g, (_, initials: string) => `${initials}·`);
}

function restoreTitles(text: string): string {
  return text
    .replace(/\b(Dr|Mr|Mrs|Ms|Prof|Sr|Jr)·/gi, (_, title: string) => `${title}.`)
    .replace(/\b([A-Z][a-z]{0,3})·(?=\s+[A-Z])/g, (_, initials: string) => `${initials}.`);
}

function splitUnits(text: string): string[] {
  const protectedText = protectTitles(text.replace(/\s+/g, " "));
  return protectedText
    .split(/\s*(?=Slide\s+\d+:)/i)
    .flatMap((block) => block.split(/(?<=[.!?])\s+/))
    .map((u) => restoreTitles(u.trim()))
    .filter((u) => u.length > 8);
}

function uniqueHits(hits: Hit[], limit: number): Hit[] {
  const out: Hit[] = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    const key = hit.text.slice(0, 100).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(hit);
    if (out.length >= limit) break;
  }
  return out;
}

function gatherSentenceHits(docs: StoredKnowledgeDoc[], tokens: string[]): Hit[] {
  const hits: Hit[] = [];
  for (const doc of docs) {
    const corpus = [
      ...doc.chunks.map((c) => c.text),
      ...(doc.chunks.length ? [] : [doc.text.slice(0, 4000)]),
    ];
    for (const block of corpus) {
      if (!block || isCorruptDocumentText(block)) continue;
      for (const unit of splitUnits(block)) {
        if (isCorruptDocumentText(unit)) continue;
        hits.push({
          docName: doc.name,
          text: unit.replace(/^Slide\s+\d+:\s*/i, "").trim(),
          score: scoreText(tokens, unit),
        });
      }
    }
  }
  return hits.sort((a, b) => b.score - a.score);
}

/** Capture a person/title name without stopping at "Dr." / "Mr." / "Ch." periods. */
function captureNameAfter(labelRe: RegExp, blob: string): string | null {
  const m = blob.match(labelRe);
  if (!m?.[1]) return null;
  let name = restoreTitles(m[1].replace(/\s+/g, " ").trim());
  name = name
    .replace(/\s+Slide\s+\d+[\s\S]*$/i, "")
    .replace(
      /\s+(Outline|Introduction|Use Case|Data Flow|Activity Diagram|System Sequence|Component Diagram|Package Diagram|ER Diagram|FYP)\b[\s\S]*$/i,
      "",
    )
    .replace(/[|;].*$/, "")
    .trim();
  name = name.split(/\s+/).slice(0, 8).join(" ").replace(/[,;:]+$/g, "").trim();
  if (name.length < 5 || /^(Dr|Mr|Mrs|Ms|Prof)\.?$/i.test(name)) return null;
  return name;
}

/** Pull a tight factual phrase when patterns match (names, supervised by, etc.). */
function extractDirectFact(question: string, texts: string[]): string | null {
  const q = question.toLowerCase();
  if (missingRequiredRelations(q, texts.join(" ")).length) return null;

  const blob = protectTitles(texts.join(" "));

  if (/supervis|advisor|guide|teacher|sir|name of supervisor/.test(q)) {
    const name =
      captureNameAfter(/supervised\s+by\s+([^|]+?)(?=\s+Slide\s+\d+|\s+Outline\b|$)/i, blob) ||
      captureNameAfter(/supervised\s+by\s+([^|]+)/i, blob) ||
      captureNameAfter(/supervisor\s*[:\-–]\s*([^|]+?)(?=\s+Slide\s+\d+|$)/i, blob) ||
      captureNameAfter(/advisor\s*[:\-–]\s*([^|]+?)(?=\s+Slide\s+\d+|$)/i, blob);
    if (name) return restoreTitles(name);
  }

  if (/student|member|group|author|submitted\s+by/.test(q) && !/father|mother|parent/.test(q)) {
    const name =
      captureNameAfter(/(?:submitted|presented|prepared)\s+by\s+([^|]+?)(?=\s+Slide\s+\d+|$)/i, blob) ||
      captureNameAfter(/group\s*members?\s*[:\-–]\s*([^|]+?)(?=\s+Slide\s+\d+|$)/i, blob) ||
      captureNameAfter(/students?\s*[:\-–]\s*([^|]+?)(?=\s+Slide\s+\d+|$)/i, blob);
    if (name) return restoreTitles(name);
  }

  if (/topic|title|project\s+name|name\s+of\s+project/.test(q)) {
    const raw = restoreTitles(blob);
    const m =
      raw.match(/(?:project\s+title|title|topic)\s*[:\-–]\s*([^|]+?)(?=\s+Slide\s+\d+|$)/i) ||
      raw.match(/\b(Nexora AI[^|]{0,100}?)(?=\s+Slide\s+\d+|$)/i);
    if (m?.[1]) return m[1].replace(/\s+/g, " ").trim();
  }

  return null;
}

function polishSnippet(text: string, maxLen = 180): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (oneLine.length <= maxLen) return oneLine;
  const cut = oneLine.slice(0, maxLen);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(", "), cut.lastIndexOf(" "));
  return `${(lastStop > 40 ? cut.slice(0, lastStop) : cut).trim()}…`;
}

function factLabel(question: string): string {
  const q = question.toLowerCase();
  if (/supervis|advisor|guide|teacher|sir/.test(q)) return "Supervisor";
  if (/student|member|group|author/.test(q)) return "Name";
  if (/topic|title|project/.test(q)) return "Project";
  return "Answer";
}

function noneAnswer(message = NO_ANSWER): KnowledgeAnswer {
  return { answer: message, sources: [], confidence: "none" };
}

function evidenceIsStrongEnough(
  question: string,
  tokens: string[],
  hit: Hit,
  intent: ReturnType<typeof detectIntent>,
): boolean {
  const coverage = tokenCoverage(tokens, hit.text);
  if (missingRequiredRelations(question, hit.text).length) return false;

  // Factual / who questions need most content words present — not a random name dump.
  if (intent === "who" || intent === "fact") {
    return coverage >= 0.75 && hit.score >= 6;
  }
  if (intent === "summary") return hit.score >= 3 && coverage >= 0.35;
  return hit.score >= 5 && coverage >= 0.5;
}

function composeConciseAnswer(
  question: string,
  intent: ReturnType<typeof detectIntent>,
  hits: Hit[],
  fullCorpus: string[],
): string {
  const source = hits[0]?.docName ?? "document";

  const direct = extractDirectFact(question, fullCorpus.length ? fullCorpus : hits.map((h) => h.text));
  if (direct) {
    return `${factLabel(question)}: ${direct}\n\nSource: ${source}`;
  }

  const texts = hits.map((h) => h.text);

  if (intent === "list" || intent === "how") {
    const lines = texts
      .flatMap((t) => protectTitles(t).split(/(?<=[.!?])\s+|•/))
      .map((l) => restoreTitles(l.replace(/^[\s\-–—*]+/, "").trim()))
      .filter((l) => l.length > 12 && l.length < 160)
      .slice(0, 5);
    if (lines.length >= 2) {
      return `${lines.map((l, i) => `${i + 1}. ${l}`).join("\n")}\n\nSource: ${source}`;
    }
  }

  if (intent === "summary") {
    return `${polishSnippet(hits[0].text, 240)}\n\nSource: ${source}`;
  }

  return `${polishSnippet(hits[0].text, 200)}\n\nSource: ${source}`;
}

/**
 * True when the question looks tied to uploaded company/project documents
 * (so we must not invent or dump unrelated chunks).
 */
export function isLikelyDocumentQuestion(question: string, docs: StoredKnowledgeDoc[]): boolean {
  const q = normalizeQuestion(question).toLowerCase();
  if (
    /document|uploaded|file|docx|pptx|pdf|fyp|final year|our project|supervisor|group member|team member|slide/.test(
      q,
    )
  ) {
    return true;
  }
  if (REQUIRED_RELATION.some((w) => q.includes(w))) return true;
  if (/\bname of\b|\bwho is\b|\bkon hai\b/.test(q)) return true;

  const tokens = tokenize(q).filter((t) => t.length > 3);
  if (!tokens.length || !docs.length) return false;
  const corpus = docs.map((d) => d.text.toLowerCase()).join("\n");
  return tokens.some((t) => corpus.includes(t));
}

/** General reasoning / explanation / math — safe to answer with AI. */
export function isLogicalOrGeneralQuestion(question: string): boolean {
  const q = normalizeQuestion(question).toLowerCase();
  if (REQUIRED_RELATION.some((w) => q.includes(w))) return false;
  if (/\bname of\b|\bwho is\b|supervisor|group member|uploaded|document|fyp\b/.test(q)) {
    return false;
  }
  return (
    /\b(explain|calculate|solve|reason|logic|difference between|compare|translate|formula|example|code|meaning of|define)\b/.test(
      q,
    ) ||
    /\bhow does\b|\bwhy does\b|\bwhat is\b|\bwhat are\b/.test(q) ||
    /^\s*[\d(].*[\d)]\s*$/.test(q)
  );
}

/**
 * Collect the best document excerpts for RAG (AI decides if they answer the question).
 * Prefer Pinecone hits; also include strong local sentence matches.
 */
export function gatherKnowledgeExcerpts(
  question: string,
  docs: StoredKnowledgeDoc[],
  remoteHits?: Hit[] | null,
  limit = 8,
): Hit[] {
  const q = normalizeQuestion(question);
  const tokens = expandTokens(tokenize(q));
  const usable = docs.filter((d) => d.text && !isCorruptDocumentText(d.text));

  const fromRemote: Hit[] = (remoteHits ?? [])
    .filter((h) => h.text && !isCorruptDocumentText(h.text))
    .map((h) => ({
      docName: h.docName,
      text: h.text.replace(/\s+/g, " ").trim(),
      score: h.score > 0 ? h.score : scoreText(tokens, h.text),
    }));

  const localHits = usable.length ? gatherSentenceHits(usable, tokens) : [];
  // Keep local hits that share at least one content token with the question.
  const localUseful = localHits.filter((h) => tokenCoverage(tokens, h.text) >= 0.25 || h.score >= 4);

  return uniqueHits(
    [...fromRemote, ...localUseful].sort((a, b) => b.score - a.score),
    limit,
  );
}

export function answerFromDocs(
  question: string,
  docs: StoredKnowledgeDoc[],
  remoteHits?: Hit[] | null,
): KnowledgeAnswer {
  const q = normalizeQuestion(question);
  if (!q) {
    return noneAnswer("Please ask a question about your uploaded documents.");
  }

  const tokens = expandTokens(tokenize(q));
  const usable = docs.filter((d) => d.text && !isCorruptDocumentText(d.text));

  if (!usable.length && !(remoteHits && remoteHits.length)) {
    return noneAnswer("Upload a document first so chunks can be searched.");
  }

  const fullCorpus = [
    ...usable.map((d) => d.text),
    ...(remoteHits ?? []).map((h) => h.text).filter((t) => t && !isCorruptDocumentText(t)),
  ];

  // Relation facts (father/mother/…) must exist in the corpus — never invent.
  if (missingRequiredRelations(q, fullCorpus.join(" ")).length) {
    return noneAnswer();
  }

  const direct = extractDirectFact(q, fullCorpus);
  if (direct) {
    const source = usable[0]?.name || remoteHits?.[0]?.docName || "document";
    return {
      answer: `${factLabel(q)}: ${direct}\n\nSource: ${source}`,
      sources: [
        {
          docName: source,
          snippet: `${factLabel(q)}: ${direct}`,
          score: 10,
        },
      ],
      confidence: "high",
    };
  }

  const remoteSentenceHits: Hit[] = [];
  for (const hit of remoteHits ?? []) {
    if (!hit.text || isCorruptDocumentText(hit.text)) continue;
    for (const unit of splitUnits(hit.text)) {
      remoteSentenceHits.push({
        docName: hit.docName,
        text: unit.replace(/^Slide\s+\d+:\s*/i, "").trim(),
        score: (hit.score > 0 ? hit.score : 0) + scoreText(tokens, unit),
      });
    }
  }

  const localHits = usable.length ? gatherSentenceHits(usable, tokens) : [];
  const hits = uniqueHits(
    [...remoteSentenceHits, ...localHits].sort((a, b) => b.score - a.score),
    3,
  );

  if (!hits.length) return noneAnswer();

  const intent = detectIntent(q);
  if (!evidenceIsStrongEnough(q, tokens, hits[0], intent)) {
    return noneAnswer();
  }

  const best = hits[0].score;
  const confidence: KnowledgeAnswer["confidence"] =
    best >= 10 ? "high" : best >= 7 ? "medium" : "low";

  // Low confidence → refuse rather than dump unrelated names/snippets.
  if (confidence === "low") return noneAnswer();

  return {
    answer: composeConciseAnswer(q, intent, hits, fullCorpus),
    sources: [
      {
        docName: hits[0].docName,
        snippet: polishSnippet(hits[0].text, 120),
        score: Number(hits[0].score.toFixed(2)),
      },
    ],
    confidence,
  };
}
