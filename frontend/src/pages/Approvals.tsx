import { useState } from "react";
import { approvals as seed } from "../data/mock";
import type { ApprovalRequest, ApprovalStatus } from "../types";

export function Approvals() {
  const [items, setItems] = useState<ApprovalRequest[]>(seed);
  const pendingCount = items.filter((i) => i.status === "pending").length;

  function setStatus(id: string, status: ApprovalStatus) {
    setItems((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p>
            Review every important action before it goes out — emails, WhatsApp replies,
            Instagram posts, proposals, or CRM tasks.
          </p>
        </div>
        <span className="badge badge-warn">{pendingCount} waiting</span>
      </div>

      <div className="list-stack">
        {items.map((item) => (
          <div className="panel" key={item.id}>
            <div className="panel-body" style={{ display: "grid", gap: "0.85rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
                <div>
                  <h3 style={{ fontSize: "1.05rem" }}>{item.action}</h3>
                  <p className="muted">
                    {item.agent} · {item.department} · {item.createdAt}
                  </p>
                </div>
                <span
                  className={`badge ${
                    item.status === "pending"
                      ? "badge-warn"
                      : item.status === "approved"
                        ? "badge-ok"
                        : "badge-hot"
                  }`}
                >
                  {item.status === "pending"
                    ? "Needs review"
                    : item.status === "approved"
                      ? "Approved"
                      : "Rejected"}
                </span>
              </div>
              <p>{item.preview}</p>
              {item.status === "pending" && (
                <div className="approval-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setStatus(item.id, "approved")}
                  >
                    Approve & send
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setStatus(item.id, "rejected")}
                  >
                    Reject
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
