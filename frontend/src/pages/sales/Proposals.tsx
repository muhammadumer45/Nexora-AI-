import { useState } from "react";
import type { FormEvent } from "react";
import { proposals as seed } from "../../data/mock";
import type { Proposal } from "../../types";

export function Proposals() {
  const [list, setList] = useState<Proposal[]>(seed);
  const [client, setClient] = useState("");
  const [city, setCity] = useState("Lahore");
  const [title, setTitle] = useState("");
  const [budget, setBudget] = useState("");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!client.trim() || !title.trim()) return;
    setList((prev) => [
      {
        id: `p-${Date.now()}`,
        client: `${client.trim()} · ${city}`,
        title: title.trim(),
        budget: budget.trim() ? `PKR ${budget.trim().replace(/^PKR\s*/i, "")}` : "PKR TBD",
        status: "draft",
        updatedAt: new Date().toISOString().slice(0, 10),
      },
      ...prev,
    ]);
    setClient("");
    setTitle("");
    setBudget("");
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="dept-tag">▤ Sales</div>
          <p>
            Fill a short brief and generate a polished proposal in PKR. The file is only
            emailed after you approve it.
          </p>
        </div>
      </div>

      <div className="grid-2">
        <form className="panel" onSubmit={onSubmit}>
          <div className="panel-head">
            <h2>New proposal</h2>
          </div>
          <div className="panel-body form-stack">
            <div className="field">
              <label htmlFor="client">Client name</label>
              <input
                id="client"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="e.g. ConsultPro"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="city">City</label>
              <select id="city" value={city} onChange={(e) => setCity(e.target.value)}>
                <option>Lahore</option>
                <option>Karachi</option>
                <option>Islamabad</option>
                <option>Rawalpindi</option>
                <option>Faisalabad</option>
                <option>Other</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="title">Project title</label>
              <input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Q4 Digital Growth Retainer"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="budget">Budget (PKR)</label>
              <input
                id="budget"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g. 450,000"
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Generate draft
            </button>
          </div>
        </form>

        <div className="panel">
          <div className="panel-head">
            <h2>Your proposals</h2>
          </div>
          <div className="panel-body list-stack">
            {list.map((p) => (
              <div className="list-item" key={p.id}>
                <div>
                  <h3>{p.title}</h3>
                  <p>
                    {p.client} · {p.budget} · {p.updatedAt}
                  </p>
                </div>
                <span
                  className={`badge ${
                    p.status === "sent"
                      ? "badge-ok"
                      : p.status === "awaiting_approval"
                        ? "badge-warn"
                        : "badge-muted"
                  }`}
                >
                  {p.status === "awaiting_approval"
                    ? "Needs approval"
                    : p.status === "sent"
                      ? "Sent"
                      : "Draft"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
