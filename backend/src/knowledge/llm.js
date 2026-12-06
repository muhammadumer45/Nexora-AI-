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

function wantsDetail(question) {
  return /\b(explain|describe|summarize|summary|compare|why|how|detail|list|steps|methodology|overview)\b/i.test(
    question,
  );
}

export async function answerFromDocuments(question, excerpts, history = []) {
  if (!excerpts?.length) return { found: false, answer: "" };

  const context = excerpts.slice(0, 9).map((excerpt, i) => {
    const page = excerpt.page ? ` page ${excerpt.page}` : "";
    const section = excerpt.sectionHeading ? ` section "${excerpt.sectionHeading}"` : "";
    const role = excerpt.role === "neighbor" ? " adjacent context" : "";
    return `[${i + 1}] Source: ${excerpt.docName}${page}${section}${role}\n${clip(excerpt.text, 1800)}`;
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
          "You are a professional knowledge-base assistant.",
          "Answer using ONLY the document excerpts below.",
          "Rules:",
          "1. Use the excerpts as the only source of facts. Never invent names, figures, dates, or citations.",
          "2. When the question needs an explanation, write a complete structured answer in markdown.",
          "3. When the question is factual, include the exact value from the excerpts.",
          "4. Cite the file and page inline, for example (Source: handbook.pdf, page 4).",
          "5. If excerpts conflict, say what each one states.",
          "6. If the excerpts do not contain enough evidence to answer, reply with exactly:",
          NOT_IN_DOCS,
          "7. Do not use outside knowledge to fill gaps.",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          prior ? `Conversation so far (for pronouns only):\n${prior}\n` : "",
          `Question: ${question}`,
          wantsDetail(question)
            ? "The user asked for an explanation. Cover each relevant point in the excerpts."
            : "Answer the question directly, then add the supporting detail that is in the excerpts.",
          `Document excerpts:\n${context}`,
        ].join("\n\n"),
      },
    ],
    { temperature: 0.1, maxTokens: wantsDetail(question) ? 1400 : 900 },
  );

  if (!text || text.includes(NOT_IN_DOCS) || /^not[_\s-]?in[_\s-]?documents\.?$/i.test(text)) {
    return { found: false, answer: "" };
  }
  return { found: true, answer: text };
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
  const messages = [
    {
      role: "system",
      content: [
        "You are a helpful professional assistant.",
        "The user's uploaded documents do not contain a grounded answer to this question.",
        "Answer from general knowledge.",
        "Do not invent private facts about real individuals.",
        "Do not pretend the answer came from the user's files.",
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
  messages.push({ role: "user", content: question });

  const useWeb = Boolean(opts.web);
  if (useWeb && config.groqWebModel) {
    try {
      const web = await chatComplete(messages, {
        model: config.groqWebModel,
        temperature: 0.2,
        maxTokens: 900,
      });
      if (web.text) return { answer: web.text, sources: web.sources, webSearch: true };
    } catch (err) {
      log("llm", {
        event: "web_model_fallback",
        detail: err instanceof Error ? err.message.slice(0, 160) : "failed",
      });
    }
  }

  const plain = await chatComplete(messages, { temperature: 0.3, maxTokens: 900 });
  return { answer: plain.text || "I could not generate an answer right now.", sources: [], webSearch: false };
}
