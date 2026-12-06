import { useState } from "react";
import { leads as seed } from "../../data/mock";
import type { Lead } from "../../types";

export function Leads() {
  const [rows, setRows] = useState<Lead[]>(seed);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(
    "Find digital marketing agencies in Lahore that have a website and a public contact.",
  );
  const [market, setMarket] = useState("Agencies");
  const [city, setCity] = useState("Lahore");
  const [count, setCount] = useState(25);
  const [needWebsite, setNeedWebsite] = useState(true);
  const [needPhone, setNeedPhone] = useState(true);

  function generate() {
    setBusy(true);
    window.setTimeout(() => {
      setRows((prev) => [
        {
          id: `l-${Date.now()}`,
          name: "Nadia Rehman",
          company: `BrightPath Agency · ${city}`,
          email: "nadia@brightpath.pk",
          score: "Hot",
          source: "Lead Generation Agent",
          createdAt: new Date().toISOString().slice(0, 10),
        },
        ...prev,
      ]);
      setBusy(false);
    }, 800);
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="dept-tag">◎ Marketing</div>
          <p>
            Describe the businesses you want in Pakistan. Review scores, then approve
            before saving to CRM.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={generate} disabled={busy}>
          {busy ? "Finding leads…" : "Generate leads"}
        </button>
      </div>

      <div className="agent-workspace">
        <section className="agent-step">
          <div className="agent-step-head">
            <span className="step-num">1</span>
            <div>
              <h2>What kind of leads?</h2>
              <p>Write in plain English — city, industry, and what you sell.</p>
            </div>
          </div>
          <div className="field">
            <label htmlFor="lead-query">Search description</label>
            <textarea
              id="lead-query"
              rows={5}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="filter-grid cols-2">
            <div className="field">
              <label htmlFor="market">Target market</label>
              <select id="market" value={market} onChange={(e) => setMarket(e.target.value)}>
                <option>Agencies</option>
                <option>Retail / E-commerce</option>
                <option>IT & software</option>
                <option>Consulting</option>
                <option>Logistics</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="city">City</label>
              <select id="city" value={city} onChange={(e) => setCity(e.target.value)}>
                <option>Lahore</option>
                <option>Karachi</option>
                <option>Islamabad</option>
                <option>Rawalpindi</option>
                <option>Faisalabad</option>
                <option>Multan</option>
                <option>Peshawar</option>
              </select>
            </div>
          </div>
        </section>

        <section className="agent-step">
          <div className="agent-step-head">
            <span className="step-num">2</span>
            <div>
              <h2>Filters</h2>
              <p>How many leads, and what contact details you need.</p>
            </div>
          </div>
          <div className="field">
            <label>Number of leads</label>
            <div className="stepper">
              <button type="button" onClick={() => setCount((c) => Math.max(5, c - 5))}>
                −
              </button>
              <strong>{count}</strong>
              <button type="button" onClick={() => setCount((c) => Math.min(100, c + 5))}>
                +
              </button>
            </div>
          </div>
          <div className="list-stack">
            <div className="toggle-row">
              <div>
                <strong style={{ fontSize: "0.9rem" }}>Must have website</strong>
                <p className="muted">Only include businesses with a public website</p>
              </div>
              <button
                type="button"
                className={`toggle${needWebsite ? " on" : ""}`}
                aria-pressed={needWebsite}
                onClick={() => setNeedWebsite((v) => !v)}
              />
            </div>
            <div className="toggle-row">
              <div>
                <strong style={{ fontSize: "0.9rem" }}>Must have phone</strong>
                <p className="muted">Prefer leads with a mobile / WhatsApp number</p>
              </div>
              <button
                type="button"
                className={`toggle${needPhone ? " on" : ""}`}
                aria-pressed={needPhone}
                onClick={() => setNeedPhone((v) => !v)}
              />
            </div>
          </div>
        </section>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Results</h2>
          <span className="badge badge-muted">{rows.length} leads</span>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Company</th>
              <th>Email</th>
              <th>Score</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((lead) => (
              <tr key={lead.id}>
                <td>
                  <strong>{lead.name}</strong>
                </td>
                <td>{lead.company}</td>
                <td className="muted">{lead.email}</td>
                <td>
                  <span className={`badge badge-${lead.score.toLowerCase()}`}>
                    {lead.score}
                  </span>
                </td>
                <td className="muted">{lead.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
