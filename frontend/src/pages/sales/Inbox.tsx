import { useState } from "react";
import { conversations } from "../../data/mock";

const suggestion =
  "Ji, bilkul — I’ve attached the updated campaign timeline (go-live 5 Nov). Happy to jump on a short WhatsApp call tomorrow if you’d like to walk through the milestones.";

export function Inbox() {
  const [activeId, setActiveId] = useState(conversations[0]?.id);
  const active = conversations.find((c) => c.id === activeId) ?? conversations[0];
  const [reply, setReply] = useState(suggestion);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="dept-tag">✉ Sales</div>
          <p>
            One inbox for WhatsApp, Instagram, and email. AI suggests a reply — you
            approve before it sends.
          </p>
        </div>
      </div>

      <div className="split">
        <div className="thread-list">
          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`thread${c.id === active?.id ? " active" : ""}`}
              onClick={() => {
                setActiveId(c.id);
                setReply(suggestion);
              }}
            >
              <strong>
                {c.contact}
                {c.unread > 0 ? ` · ${c.unread} new` : ""}
              </strong>
              <div className="preview">
                {c.channel} · {c.dealStage}
              </div>
              <div className="preview">{c.preview}</div>
            </button>
          ))}
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>{active?.contact}</h2>
              <p className="muted">
                {active?.channel} · Deal stage: {active?.dealStage}
              </p>
            </div>
            <span className="badge badge-ok">CRM linked</span>
          </div>
          <div className="panel-body composer-box">
            <div className="list-item">
              <div>
                <h3>Latest message</h3>
                <p>{active?.preview}</p>
              </div>
            </div>
            <div className="field">
              <label htmlFor="ai-reply">Suggested reply (edit if needed)</label>
              <textarea
                id="ai-reply"
                rows={5}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
            </div>
            <div className="approval-actions">
              <button type="button" className="btn btn-primary btn-sm">
                Ask to send
              </button>
              <button
                type="button"
                className="btn btn-ghost dark btn-sm"
                onClick={() => setReply(suggestion)}
              >
                New suggestion
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
