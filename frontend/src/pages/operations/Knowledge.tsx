import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAuth } from "../../context/AuthContext";
import { useAuthorization } from "../../context/AuthorizationContext";
import {
  askKnowledgeApi,
  checkKnowledgeApiHealth,
  type AskMode,
} from "../../lib/knowledge/api";
import {
  clearConversation,
  loadConversation,
  saveConversation,
  toHistory,
  type StoredChatTurn,
} from "../../lib/knowledge/conversation";
import { parseUploadedDocument } from "../../lib/knowledge/parseDocument";
import {
  addKnowledgeDoc,
  knowledgeStorageLabel,
  loadKnowledgeDocs,
  removeKnowledgeDoc,
} from "../../lib/knowledge/store";
import type { StoredKnowledgeDoc } from "../../lib/knowledge/types";

type UploadStep =
  | null
  | "validating"
  | "extracting"
  | "chunking"
  | "indexing"
  | "ready";

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-PK", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function uploadStepLabel(step: UploadStep): string {
  switch (step) {
    case "validating":
      return "Validating file…";
    case "extracting":
      return "Extracting text…";
    case "chunking":
      return "Chunking document…";
    case "indexing":
      return "Indexing and verifying…";
    case "ready":
      return "Ready";
    case null:
      return "Upload document";
    default: {
      const _exhaustive: never = step;
      return String(_exhaustive);
    }
  }
}

export function Knowledge() {
  const { user } = useAuth();
  const { company } = useAuthorization();
  const companyId = company?.id ?? "local";
  const fileRef = useRef<HTMLInputElement>(null);
  const turnsEndRef = useRef<HTMLDivElement>(null);

  const [docs, setDocs] = useState<StoredKnowledgeDoc[]>([]);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<StoredChatTurn[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState<UploadStep>(null);
  const [asking, setAsking] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storageHint, setStorageHint] = useState<string | null>(null);
  const [apiReady, setApiReady] = useState(false);
  const [focusDocId, setFocusDocId] = useState("");
  const [extractDetail, setExtractDetail] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingDocs(true);
    setError(null);
    setTurns(loadConversation(companyId));

    void (async () => {
      try {
        const loaded = await loadKnowledgeDocs(companyId);
        if (cancelled) return;
        setDocs(loaded);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load knowledge docs.");
        }
      } finally {
        if (!cancelled) setLoadingDocs(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [companyId]);

  // Backend health: check on mount, retry while offline, refresh on window focus.
  useEffect(() => {
    let cancelled = false;

    async function refreshHealth() {
      const healthy = await checkKnowledgeApiHealth();
      if (cancelled) return;
      setApiReady(healthy);
      setStorageHint(
        healthy
          ? "RAG API ready — documents are embedded in Pinecone; answers use your knowledge base first, then general AI."
          : "Knowledge API offline. In a second terminal run: cd backend && npm run dev  (VITE_API_URL should be http://localhost:5000).",
      );
    }

    void refreshHealth();
    const interval = window.setInterval(() => {
      void refreshHealth();
    }, 5000);
    const onFocus = () => {
      void refreshHealth();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  useEffect(() => {
    saveConversation(companyId, turns);
  }, [companyId, turns]);

  useEffect(() => {
    turnsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, asking]);

  const totalChunks = useMemo(
    () => docs.reduce((sum, d) => sum + d.chunks.length, 0),
    [docs],
  );

  async function onUpload(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setUploading(true);
    try {
      let next = docs;
      for (const file of Array.from(files)) {
        setUploadStep("validating");
        setUploadStep("extracting");
        const parsed = await parseUploadedDocument(file, (progress) => {
          const label =
            progress.phase === "ocr"
              ? `OCR page ${progress.page ?? "?"} of ${progress.pageCount ?? "?"}`
              : `Reading page ${progress.page ?? "?"} of ${progress.pageCount ?? "?"}`;
          setExtractDetail(label);
        });
        if (parsed.text.trim().length < 20) {
          throw new Error(`Could not extract enough text from ${file.name}.`);
        }
        setUploadStep("chunking");
        setUploadStep("indexing");
        next = await addKnowledgeDoc(companyId, parsed, user?.id ?? null);
      }
      setDocs(next);
      setUploadStep("ready");
      const saved = next[0];
      const indexedCount = saved?.stats?.indexedCount ?? saved?.chunks.length ?? 0;
      const pageCount = saved?.stats?.pageCount ?? 0;
      setStorageHint(
        `Indexed ${indexedCount} chunks${pageCount ? ` from ${pageCount} pages` : ""} into ${knowledgeStorageLabel()}.`,
      );
      setApiReady(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      setUploadStep(null);
      setExtractDetail(null);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
      window.setTimeout(() => setUploadStep(null), 1200);
    }
  }

  async function onDelete(docId: string) {
    setError(null);
    try {
      setDocs(await removeKnowledgeDoc(companyId, docId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove file.");
    }
  }

  async function onAsk(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || asking) return;

    setAsking(true);
    setError(null);
    setQuestion("");

    const userTurn: StoredChatTurn = {
      id: crypto.randomUUID(),
      role: "user",
      text: q,
    };
    const historyBefore = turns;
    setTurns((prev) => [...prev, userTurn]);

    try {
      const result = await askKnowledgeApi({
        companyId,
        question: q,
        history: toHistory(historyBefore),
        documentId: focusDocId || undefined,
      });

      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: result.answer,
          sources: result.sources,
          externalSources: result.externalSources,
          webSearch: result.webSearch,
          confidence: result.confidence,
          mode: result.mode as AskMode,
        },
      ]);
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: err instanceof Error ? err.message : "Could not answer right now.",
          confidence: "none",
        },
      ]);
    } finally {
      setAsking(false);
    }
  }

  function askSuggestion(text: string) {
    setQuestion(text);
  }

  function onClearChat() {
    clearConversation(companyId);
    setTurns([]);
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="dept-tag">Operations · Knowledge Agent</div>
          <p>
            Production RAG: the full document is extracted, chunked by section, and indexed in Pinecone.
            Answers stay on your files when the evidence is there, and are labeled when they come from general AI.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,.pptx,.txt,.md,.csv,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            multiple
            hidden
            onChange={(e) => void onUpload(e.target.files)}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={uploading || loadingDocs}
            onClick={() => fileRef.current?.click()}
          >
            {uploading ? uploadStepLabel(uploadStep) : "Upload document"}
          </button>
          <button
            type="button"
            className="btn btn-ghost dark"
            disabled={!turns.length || asking}
            onClick={onClearChat}
          >
            Clear chat
          </button>
        </div>
      </div>

      {storageHint && <p className="auth-info">{storageHint}</p>}
      {uploadStep && uploading && (
        <p className="auth-info knowledge-upload-status">
          Status: <strong>{uploadStepLabel(uploadStep)}</strong>
          {extractDetail ? ` — ${extractDetail}` : ""}
        </p>
      )}
      {error && <p className="auth-error">{error}</p>}

      <div className="grid-2 knowledge-layout">
        <div className="panel knowledge-chat">
          <div className="panel-head">
            <h2>Ask Knowledge Agent</h2>
            <span className="badge badge-muted">
              {docs.length} file{docs.length === 1 ? "" : "s"} · {totalChunks} chunks
              {apiReady ? " · API online" : " · API offline"}
            </span>
          </div>
          <div className="panel-body knowledge-chat-body">
            {turns.length === 0 && (
              <div className="knowledge-empty">
                <h3>Ask anything from your files</h3>
                <p className="muted">
                  Upload PDF, DOCX, TXT, or CSV. Questions retrieve semantic chunks from Pinecone,
                  then the LLM writes a clear answer.
                </p>
                <div className="chip-row">
                  {[
                    "What is the topic of this project?",
                    "Summarize this document",
                    "List the main points",
                    "What evaluation criteria are mentioned?",
                  ].map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="btn btn-sm btn-ghost dark"
                      onClick={() => askSuggestion(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="knowledge-turns">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`knowledge-bubble ${turn.role === "user" ? "is-user" : "is-bot"}`}
                >
                  <div className="knowledge-bubble-label">
                    {turn.role === "user" ? "You" : "Knowledge Agent"}
                    {turn.role === "assistant" && turn.mode === "knowledge" && (
                      <span className="badge badge-ok">Source: Uploaded Document</span>
                    )}
                    {turn.role === "assistant" && turn.mode === "general" && (
                      <span className="badge badge-muted">
                        {turn.webSearch ? "Source: AI Knowledge · Web" : "Source: AI Knowledge"}
                      </span>
                    )}
                  </div>
                  <div className="knowledge-bubble-text knowledge-md">
                    {turn.role === "assistant" ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{turn.text}</ReactMarkdown>
                    ) : (
                      turn.text
                    )}
                  </div>
                  {turn.mode === "knowledge" && turn.sources && turn.sources.length > 0 && (
                    <div className="knowledge-sources">
                      <div className="knowledge-sources-label">Sources</div>
                      {turn.sources.map((src, i) => (
                        <div key={`${turn.id}-${i}`} className="knowledge-source">
                          <strong>
                            {src.docName}
                            {src.page ? ` · page ${src.page}` : ""}
                            {src.sectionHeading ? ` · ${src.sectionHeading}` : ""}
                          </strong>
                          <span>{src.snippet}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {turn.mode === "general" && turn.externalSources && turn.externalSources.length > 0 && (
                    <div className="knowledge-sources">
                      {turn.externalSources.map((src) => (
                        <div key={src.url} className="knowledge-source">
                          <strong>External source</strong>
                          <a href={src.url} target="_blank" rel="noreferrer">
                            {src.title || src.url}
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {asking && (
                <div className="knowledge-bubble is-bot">
                  <div className="knowledge-bubble-label">Knowledge Agent</div>
                  <div className="knowledge-bubble-text muted knowledge-thinking">
                    Searching knowledge base, then composing answer…
                  </div>
                </div>
              )}
              <div ref={turnsEndRef} />
            </div>

            <form className="knowledge-ask-form" onSubmit={(e) => void onAsk(e)}>
              <div className="field knowledge-focus">
                <label htmlFor="kb-doc">Search in</label>
                <select
                  id="kb-doc"
                  value={focusDocId}
                  onChange={(e) => setFocusDocId(e.target.value)}
                  disabled={asking || !docs.length}
                >
                  <option value="">All documents</option>
                  {docs.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ flex: 1, margin: 0 }}>
                <label htmlFor="kb-q" className="sr-only">
                  Your question
                </label>
                <textarea
                  id="kb-q"
                  rows={2}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    if (asking || !question.trim()) return;
                    e.currentTarget.form?.requestSubmit();
                  }}
                  placeholder="Ask about your documents, or anything else…"
                  disabled={asking}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={asking || !question.trim()}
              >
                {asking ? "Thinking…" : "Ask"}
              </button>
            </form>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Uploaded files</h2>
          </div>
          <div className="panel-body">
            {loadingDocs ? (
              <p className="muted">Loading documents…</p>
            ) : docs.length === 0 ? (
              <p className="muted">
                No files yet. Upload PDF / DOCX / TXT / CSV — text is chunked and indexed in
                Pinecone via the secure backend API.
              </p>
            ) : (
              <div className="list-stack">
                {docs.map((doc) => (
                  <div className="list-item" key={doc.id}>
                    <div>
                      <h3>{doc.name}</h3>
                      <p>
                        {doc.type}
                        {doc.stats?.pageCount ? ` · ${doc.stats.pageCount} pages` : ""}
                        {doc.stats?.extractedChars
                          ? ` · ${doc.stats.extractedChars.toLocaleString()} chars extracted`
                          : ""}
                        {` · ${doc.chunks.length} chunks`}
                        {doc.stats?.indexedCount != null
                          ? ` · ${doc.stats.indexedCount} indexed`
                          : ""}
                        {doc.stats?.status === "indexed" ? " · Indexed" : ""}
                        {` · ${formatBytes(doc.sizeBytes)} · ${formatDate(doc.uploadedAt)}`}
                      </p>
                      {doc.stats?.warnings?.length ? (
                        <p>{doc.stats.warnings.slice(0, 2).join(" ")}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost dark"
                      onClick={() => void onDelete(doc.id)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
