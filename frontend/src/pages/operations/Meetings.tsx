import { meetings } from "../../data/mock";

export function Meetings() {
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="dept-tag">◉ Operations</div>
          <p>
            Upload a call recording. We create a transcript, summary, and follow-up
            tasks. Tasks are added to CRM only after you approve.
          </p>
        </div>
        <button type="button" className="btn btn-primary">
          Upload audio
        </button>
      </div>

      <div className="dash-actions">
        <div className="action-card violet">
          <div className="action-illu">🎙</div>
          <div>
            <h3>Recorded Zoom / Meet call?</h3>
            <p>Upload MP3 or M4A. Works well for English and Urdu-mixed business calls.</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm">
            Choose file
          </button>
        </div>
        <div className="action-card mint">
          <div className="action-illu">✓</div>
          <div>
            <h3>You stay in control</h3>
            <p>Summaries are editable. No CRM task is created without your approval.</p>
          </div>
        </div>
      </div>

      <div className="list-stack">
        {meetings.map((m) => (
          <div className="panel" key={m.id}>
            <div className="panel-body" style={{ display: "grid", gap: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
                <div>
                  <h3 style={{ fontSize: "1.05rem" }}>{m.title}</h3>
                  <p className="muted">
                    {m.date} · {m.duration}
                    {m.actionItems > 0 ? ` · ${m.actionItems} tasks` : ""}
                  </p>
                </div>
                <span
                  className={`badge ${
                    m.status === "approved"
                      ? "badge-ok"
                      : m.status === "ready"
                        ? "badge-warn"
                        : "badge-muted"
                  }`}
                >
                  {m.status === "approved"
                    ? "Approved"
                    : m.status === "ready"
                      ? "Ready to review"
                      : "Processing"}
                </span>
              </div>
              <p>{m.summary}</p>
              {m.status === "ready" && (
                <div className="approval-actions">
                  <button type="button" className="btn btn-primary btn-sm">
                    Approve tasks
                  </button>
                  <button type="button" className="btn btn-ghost dark btn-sm">
                    Edit summary
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
