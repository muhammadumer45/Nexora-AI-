import { useState } from "react";
import { drafts as seed } from "../../data/mock";
import type { ContentDraft } from "../../types";

export function Content() {
  const [items] = useState<ContentDraft[]>(seed);
  const [topic, setTopic] = useState("WhatsApp sales tips for Pakistani retailers");
  const [platform, setPlatform] = useState<"Instagram" | "Facebook" | "LinkedIn">("Instagram");

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="dept-tag">◎ Marketing</div>
          <p>
            Create social posts for Instagram, Facebook, or LinkedIn. Drafts are saved
            for review — nothing posts until you approve.
          </p>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h2>New draft</h2>
          </div>
          <div className="panel-body form-stack">
            <div className="field">
              <label htmlFor="platform">Platform</label>
              <select
                id="platform"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as typeof platform)}
              >
                <option>Instagram</option>
                <option>Facebook</option>
                <option>LinkedIn</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="topic">What should the post say?</label>
              <textarea
                id="topic"
                rows={4}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Promote our Ramadan offer for Karachi stores"
              />
            </div>
            <button type="button" className="btn btn-primary">
              Generate draft
            </button>
          </div>
        </div>

        <div className="list-stack">
          {items.map((d) => (
            <div className="panel" key={d.id}>
              <div className="panel-body">
                <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
                  <h3 style={{ fontSize: "1rem" }}>{d.platform}</h3>
                  <span
                    className={`badge ${
                      d.status === "published"
                        ? "badge-ok"
                        : d.status === "scheduled"
                          ? "badge-warn"
                          : "badge-muted"
                    }`}
                  >
                    {d.status === "published"
                      ? "Published"
                      : d.status === "scheduled"
                        ? "Scheduled"
                        : "Draft"}
                  </span>
                </div>
                <p style={{ marginTop: "0.75rem" }}>{d.caption}</p>
                <div className="chip-row">
                  {d.hashtags.map((tag) => (
                    <span className="chip" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
                {d.scheduledFor && (
                  <p className="muted" style={{ marginTop: "0.65rem" }}>
                    Scheduled · {d.scheduledFor}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
