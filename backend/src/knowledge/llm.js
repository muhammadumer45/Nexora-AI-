import { config } from "../config.js";
import { log } from "./log.js";
import { withRetry } from "./retry.js";

const NOT_IN_DOCS = "NOT_IN_DOCUMENTS";

function clip(text, max) {
  const value = String(text || "").trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

async function chatComplete(messages, opts = {}) {
  const key = config.groqApiKey;
  if (!key) throw new Error("Missing GROQ_API_KEY");
  const model = opts.model || config.groqModel || "openai/gpt-oss-20b";

  const json = await withRetry(async () => {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: opts.temperature ?? 0.2,
        max_tokens: opts.maxTokens ?? 900,
        messages,
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 45000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const err = new Error(`AI error (${res.status}): ${body.slice(0, 300) || res.statusText}`);
      err.retryAfter = res.headers.get("retry-after");
      err.status = res.status;
      throw err;
    }
    return res.json();
  });

  const message = json.choices?.[0]?.message ?? {};
  const text = String(message.content ?? "").trim();
  const sources = extractWebSources(message, text);
  log("llm", { model, chars: text.length, webSources: sources.length });
  return { text, sources, raw: message };
}

function extractWebSources(message, text) {
  const sources = [];
  const seen = new Set();
  const push = (url, title = "") => {
    const clean = String(url || "").trim();
    if (!/^https?:\/\//i.test(clean) || seen.has(clean)) return;
    seen.add(clean);
    sources.push({ url: clean, title: String(title || "").trim() });
  };

  const tools = message.executed_tools || message.tool_calls || [];
  const blob = [text, JSON.stringify(tools)].join("\n");
  for (const match of blob.matchAll(/https?:\/\/[^\s)\]>"']+/g)) {
    push(match[0].replace(/[.,]+$/, ""));
  }
  return sources.slice(0, 6);
}

export async function rewriteQuery(question, history = []) {
  const recent = (history || []).slice(-6);
  if (!recent.length) return question;

  const transcript = recent
    .map((turn) => {
      const role = turn.role === "assistant" ? "Assistant" : "User";
      return `${role}: ${clip(turn.text || turn.content, 400)}`;
    })
    .join("\n");

  try {
    const { text } = await chatComplete(
      [
        {
          role: "system",
          content: [
            "You convert follow-up questions into standalone search queries.",
            "Replace pronouns (it, its, they, them, this, that, these) with the concrete subject from chat history.",
            "Keep exact names, dates, and numbers.",
            "Return ONLY the rewritten query. No quotes. No explanation.",
          ].join(" "),
        },
        {
          role: "user",
          content: `Chat history:\n${transcript}\n\nLatest question: ${question}\n\nStandalone search query:`,
        },
      ],
      { temperature: 0.1, maxTokens: 120 },
    );
    const clean = text.replace(/^["']|["']$/g, "").trim();
    return clean || question;
  } catch (err) {
    log("rewrite", { event: "fallback_original", detail: err instanceof Error ? err.message.slice(0, 140) : "failed" });
    return question;
  }
}

export async function alternativeQueries(question, rewritten) {
  try {
    const { text } = await chatComplete(
      [
        {
          role: "system",
          content: [
            "Write 2 alternative search queries that could find the answer inside a company document.",
            "Use different wording, include likely section terms, and keep exact names, dates, and numbers.",
            "Return one query per line. No numbering. No explanation.",
          ].join(" "),
        },
        {
          role: "user",
          content: `Question: ${question}\nCurrent query: ${rewritten}`,
        },
      ],
      { temperature: 0.2, maxTokens: 160 },
    );
    return text
      .split("\n")
      .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
      .filter((line) => line.length > 2)
      .slice(0, 2);
  } catch (err) {
    log("rewrite", { event: "alternatives_skipped", detail: err instanceof Error ? err.message.slice(0, 140) : "failed" });
    return [];
  }
}

/** Greetings and tiny social turns should not be forced through document retrieval. */
export function isSmallTalk(question) {
  const q = String(question || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!q || q.split(" ").length > 6) return false;
  return /^(?:hi|hii|hello|hey|yo|aoa|assalam(?:u)?(?: alaikum)?|assalam o alaikum|salam|salaam|good morning|good evening|good afternoon|good night|thanks|thank you|how are you|who are you|ok|okay|bye)(?: there| nexora)?$/.test(
    q,
  );
}

/** Attach the source line the product requires. The model is not trusted to remember it. */
export function labelAnswer(answer, source, options = {}) {
  let body = String(answer || "")
    .replace(/\n*Source:\s*(Uploaded Document|AI Knowledge)\s*$/i, "")
    .trim();
  if (source === "document") {
    return `${body}\n\nSource: Uploaded Document`;
  }
  const note = "This answer was not found in the uploaded file.";
  if (options.notInFile && !body.toLowerCase().includes(note.toLowerCase())) {
    body = body ? `${note}\n\n${body}` : note;
  }
  return `${body}\n\nSource: AI Knowledge`;
}

/** How long and how structured the answer should be, judged from the question. */
export function answerShape(question) {
  const q = String(question || "").trim();
  if (/\b(compare|contrast|difference|versus|vs\.?)\b/i.test(q)) return "compare";
  if (/\b(list|points|features|objectives|criteria|steps|outline|components|modules)\b/i.test(q)) {
    return "list";
  }
  if (
    /\b(explain|describe|summarize|summary|why|how|detail|overview|architecture|elaborate|walk me through|in detail)\b/i.test(
      q,
    )
  ) {
    return "detail";
  }
  if (q.length <= 140) return "brief";
  return "detail";
}

function shapeInstruction(shape) {
  switch (shape) {
    case "brief":
      return [
        "This question wants a short factual answer.",
        "Write 1 or 2 sentences only. Lead with the fact.",
        "Bold the key name, number, or term once.",
        "Do not add headings, background, or a second sentence that repeats the same fact.",
      ].join(" ");
    case "list":
      return [
        "This question wants a list.",
        "Start with one short sentence, then a markdown bullet list.",
        "One item per bullet. Skip anything the question did not ask for.",
      ].join(" ");
    case "compare":
      return [
        "This question wants a comparison.",
        "Open with one sentence that states the difference, then short bullets.",
        "Do not paste tables or document headings.",
      ].join(" ");
    case "detail":
      return [
        "This question wants a clear explanation.",
        "Open with one sentence that answers it, then only the useful detail from the excerpts.",
        "Use short paragraphs or bullets. Add a heading only when there are two or more distinct parts.",
        "Stay readable. Do not reproduce the document.",
      ].join(" ");
    default: {
      const _exhaustive = shape;
      throw new Error(`Unsupported answer shape: ${_exhaustive}`);
    }
  }
}

function readableText(text) {
  return String(text || "")
    .replace(/\[\[kb\]\][\s\S]*?\[\[\/kb\]\]/g, " ")
    .replace(/_{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function cleanSnippet(text) {
  const value = readableText(text)
    .replace(/#{1,6}\s*/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^.*?\btable of contents\b\s*/i, "")
    .trim();
  const parts = value.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
  const prose = parts.find((part) => part.length >= 40 && part.length <= 180);
  const picked = prose || value;
  if (picked.length <= 160) return picked;
  return `${picked.slice(0, 157).trim()}…`;
}

function polishAnswer(text) {
  return String(text || "")
    .replace(/\s*\[(\d+)\]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function answerFromDocuments(question, excerpts, history = []) {
  if (!excerpts?.length) return { found: false, answer: "" };

  const shape = answerShape(question);
  const context = excerpts.slice(0, 12).map((excerpt, i) => {
    const page = excerpt.page ? ` page ${excerpt.page}` : "";
    const section = excerpt.sectionHeading ? ` section "${excerpt.sectionHeading}"` : "";
    const role = excerpt.role === "neighbor" ? " adjacent context" : "";
    return `[${i + 1}] Source: ${excerpt.docName}${page}${section}${role}\n${clip(readableText(excerpt.text), 1400)}`;
  }).join("\n\n");

  const prior = (history || [])
    .slice(-4)
    .map((turn) => `${turn.role === "assistant" ? "Assistant" : "User"}: ${clip(turn.text || turn.content, 300)}`)
    .join("\n");

  const { text } = await chatComplete(
    [
      {
        role: "system",
        content: [
          "You are a professional knowledge-base assistant. Write answers that are clear, useful, and easy to scan.",
          "Use ONLY the document excerpts as facts. Never invent names, figures, dates, or citations.",
          "Match the length to the question. A name or fact stays short. An explanation stays structured. Do not pad a short question into an essay, and do not shrink an explanation into a fragment.",
          "Say each fact once. Do not repeat a name in parentheses or copy table-of-contents lines, underscore separators, or raw headings.",
          "The interface already shows sources, so do not add [1] citations or a source footer.",
          "If excerpts conflict, mention both briefly in the same shape as the rest of the answer.",
          "If the excerpts do not contain the answer, reply with exactly:",
          NOT_IN_DOCS,
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          prior ? `Conversation so far (for pronouns only):\n${prior}\n` : "",
          `Question: ${question}`,
          shapeInstruction(shape),
          `Document excerpts:\n${context}`,
        ].join("\n\n"),
      },
    ],
    {
      temperature: 0.2,
      maxTokens: shape === "brief" ? 220 : shape === "list" ? 520 : shape === "compare" ? 700 : 1100,
    },
  );

  const answer = polishAnswer(text);
  if (!answer || answer.includes(NOT_IN_DOCS) || /^not[_\s-]?in[_\s-]?documents\.?$/i.test(answer)) {
    return { found: false, answer: "" };
  }
  return { found: true, answer };
}

export function wantsWebSearch(question) {
  const mode = String(config.groqWebSearch || "auto").toLowerCase();
  if (mode === "off" || mode === "false") return false;
  if (mode === "on" || mode === "true") return true;
  return /\b(current|currently|latest|today|this year|who is|ceo|president|news|price|weather|as of|right now)\b/i.test(
    question,
  );
}

export async function answerGeneral(question, history = [], opts = {}) {
  const smallTalk = Boolean(opts.smallTalk) || isSmallTalk(question);
  const messages = [
    {
      role: "system",
      content: smallTalk
        ? [
            "You are a helpful professional assistant.",
            "The user is greeting you or making small talk.",
            "Reply naturally and briefly. Do not refuse. Do not say the question is missing from a document.",
            "Do not add a source line.",
          ].join(" ")
        : [
            "You are a helpful professional assistant.",
            "The user's uploaded documents do not contain a grounded answer to this question.",
            "Answer from general knowledge. Never leave the question unanswered and never refuse a normal question.",
            "Match the length to the question: a fact is one or two sentences, a list is bullets, an explanation is structured and only as long as it needs to be.",
            "Do not invent private facts about real individuals.",
            "Do not pretend the answer came from the user's files.",
            "Do not add a source line.",
            "If you rely on a web result, include the source URL.",
            "Use markdown when it makes the answer clearer.",
          ].join(" "),
    },
  ];

  for (const turn of (history || []).slice(-6)) {
    const role = turn.role === "assistant" ? "assistant" : "user";
    const content = clip(turn.text || turn.content, 800);
    if (content) messages.push({ role, content });
  }
  messages.push({
    role: "user",
    content: smallTalk ? question : `${question}\n\n${shapeInstruction(answerShape(question))}`,
  });

  const shape = smallTalk ? "brief" : answerShape(question);
  const maxTokens = shape === "brief" ? 280 : shape === "list" ? 520 : shape === "compare" ? 700 : 1000;
  const useWeb = Boolean(opts.web);
  if (useWeb && config.groqWebModel) {
    try {
      const web = await chatComplete(messages, {
        model: config.groqWebModel,
        temperature: 0.2,
        maxTokens,
      });
      if (web.text) {
        return { answer: polishAnswer(web.text), sources: web.sources, webSearch: true };
      }
    } catch (err) {
      log("llm", {
        event: "web_model_fallback",
        detail: err instanceof Error ? err.message.slice(0, 160) : "failed",
      });
    }
  }

  const plain = await chatComplete(messages, { temperature: 0.3, maxTokens });
  return {
    answer: polishAnswer(plain.text) || "I could not generate an answer right now.",
    sources: [],
    webSearch: false,
  };
}
