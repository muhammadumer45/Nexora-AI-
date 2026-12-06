import { useState } from "react";
import { connections as seed } from "../data/mock";
import type { Connection } from "../types";

const tips: Record<string, string> = {
  WhatsApp: "Most Pakistani clients message on WhatsApp Business.",
  Instagram: "Great for local brand content and DMs.",
  Messenger: "Optional — connect if your audience uses Facebook chat.",
  Email: "Use your company.pk inbox for proposals and follow-ups.",
};

export function Connections() {
  const [items, setItems] = useState<Connection[]>(seed);

  function toggle(id: string) {
    setItems((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              status: c.status === "connected" ? "disconnected" : "connected",
              account:
                c.status === "connected"
                  ? undefined
                  : c.account ??
                    (c.name === "WhatsApp"
                      ? "+92 3XX ••• XXXX"
                      : c.name === "Email"
                        ? "hello@yourcompany.pk"
                        : `@yourbrand`),
            }
          : c,
      ),
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p>
            Connect the channels your Pakistani customers already use. Agents read and
            draft messages here — sending still needs your approval.
          </p>
        </div>
      </div>

      <div className="stats-grid">
        {items.map((c) => (
          <div className="panel" key={c.id}>
            <div className="panel-body" style={{ display: "grid", gap: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <h3 style={{ fontSize: "1.05rem" }}>{c.name}</h3>
                <span
                  className={`badge ${
                    c.status === "connected" ? "badge-ok" : "badge-muted"
                  }`}
                >
                  {c.status === "connected" ? "Connected" : "Not connected"}
                </span>
              </div>
              <p className="muted">{c.account ?? "Tap Connect to link this channel"}</p>
              <p className="muted">{tips[c.name]}</p>
              <button
                type="button"
                className={`btn btn-sm ${c.status === "connected" ? "btn-ghost dark" : "btn-primary"}`}
                onClick={() => toggle(c.id)}
              >
                {c.status === "connected" ? "Disconnect" : "Connect"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
