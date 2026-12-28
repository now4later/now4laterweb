"use client";

import { useEffect, useState } from "react";

type Run = { id: string; status: string; startedAt: string; finishedAt: string | null; foundCount: number; createdCount: number; summary: string | null; error: string | null };
type RunLead = { id: string; businessName: string | null; website: string | null; city: string | null; state: string | null; email: string | null; phone: string | null; status: string; serviceInterest: string | null };
type BotStatus = { prospectScout: { status: string; sourceConnected: boolean; scheduleSecured: boolean; leadsToday: number; target: number }; runs: Run[] };

export default function BotStatus() {
  const [data, setData] = useState<BotStatus | null>(null);
  const [error, setError] = useState("");
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [running, setRunning] = useState(false);
  const [runMessage, setRunMessage] = useState("");
  const [expandedRuns, setExpandedRuns] = useState<string[]>([]);
  const [runLeads, setRunLeads] = useState<Record<string, RunLead[]>>({});
  const [loadingRun, setLoadingRun] = useState<string | null>(null);
  const [runErrors, setRunErrors] = useState<Record<string, string>>({});

  async function toggleRun(runId: string) {
    if (expandedRuns.includes(runId)) { setExpandedRuns((current) => current.filter((id) => id !== runId)); return; }
    setExpandedRuns((current) => [...current, runId]);
    if (runLeads[runId]) return;
    setLoadingRun(runId);
    try {
      const response = await fetch(`/api/chandler/bots/runs/${runId}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load this run’s prospects.");
      setRunLeads((current) => ({ ...current, [runId]: result.leads || [] }));
    } catch (reason) { setRunErrors((current) => ({ ...current, [runId]: reason instanceof Error ? reason.message : "Could not load prospects." })); }
    finally { setLoadingRun(null); }
  }

  async function refreshStatus() {
    const response = await fetch("/api/chandler/bots", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not load bot status.");
    setData(result);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/chandler/bots", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load bot status.");
      if (active) setData(result);
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load bot status."); });
    return () => { active = false; };
  }, []);

  async function runScout() {
    setRunning(true);
    setRunMessage("");
    try {
      const response = await fetch("/api/chandler/bots/run", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Prospect Scout could not be started.");
      if (result.status === "SUCCEEDED") {
        setRunMessage(result.summary || ("Prospect Scout reviewed " + (result.found ?? 0) + " listings and added " + (result.created ?? 0) + " prospects."));
      } else if (result.status === "BLOCKED") {
        setRunMessage("Prospect Scout is blocked. Check the provider connection and scheduled worker setup.");
      } else {
        setRunMessage(result.error || "Prospect Scout did not complete. Check the run history.");
      }
      await refreshStatus();
    } catch (reason) {
      setRunMessage(reason instanceof Error ? reason.message : "Prospect Scout could not be started.");
      try { await refreshStatus(); } catch {}
    } finally {
      setRunning(false);
    }
  }

  return <section className="dashboard-panel bot-status-panel" id="bots">
    <div className="panel-heading"><div><div className="eyebrow">BOT AUTOMATION</div><h2>What the bots are doing</h2></div><button type="button" className="panel-icon" aria-label="Open bot connection details" aria-expanded={showDiagnostics} onClick={() => setShowDiagnostics((open) => !open)}>⚙</button></div>
    <p>This status comes from real provider and run records. A bot only shows ready when its scheduled worker and data connection are available.</p>
    {showDiagnostics && <div className="bot-check-grid" role="region" aria-label="Bot connection details"><div><span>DataForSEO login</span><strong>{data?.prospectScout.sourceConnected ? "Environment variables detected" : "Not detected"}</strong></div><div><span>Scheduled worker secret</span><strong>{data?.prospectScout.scheduleSecured ? "Detected" : "Not detected"}</strong></div><div><span>Next step</span><strong>Check provider connection and run history</strong></div></div>}
    {!data && !error && <p className="bot-status-line">Checking bot connections…</p>}
    {error && <p className="bot-status-line bot-status-error">{error}</p>}
    {data && <>
      <div className="bot-worker-row">
        <div><strong>Prospect Scout</strong><small>Finds businesses across U.S. markets, checks for a website, and adds qualified prospects automatically.</small></div>
        <span className={"bot-state " + (data.prospectScout.status === "READY" ? "bot-state-ready" : "")}><i />{data.prospectScout.status === "READY" ? "Ready to run" : "Waiting for connection"}</span>
      </div>
      <div className="bot-action-row">
        <button type="button" className="primary-button" onClick={runScout} disabled={running || !data.prospectScout.sourceConnected || !data.prospectScout.scheduleSecured}>{running ? "Running Prospect Scout…" : "Run Prospect Scout"}</button>
        <small>Runs a live provider search and saves new prospects to the lead pipeline.</small>
      </div>
      {runMessage && <p className="bot-status-line" role="status">{runMessage}</p>}
      <div className="bot-check-grid">
        <div><span>Business data source</span><strong>{data.prospectScout.sourceConnected ? "Connected" : "Needs provider credentials"}</strong></div>
        <div><span>Daily schedule</span><strong>{data.prospectScout.scheduleSecured ? "Secured" : "Not configured"}</strong></div>
        <div><span>Prospects added today</span><strong>{data.prospectScout.leadsToday} / {data.prospectScout.target}</strong></div>
      </div>
      <div className="bot-run-list"><h3>Recent bot runs</h3>{data.runs.length === 0 ? <p>No runs yet. A run will appear here with its result or exact setup block.</p> : data.runs.map((run) => <article key={run.id}>
        <span className={"bot-run-dot bot-run-" + run.status.toLowerCase()} />
        <div className="bot-run-content"><strong>{run.status === "SUCCEEDED" ? run.summary || "Prospect Scout completed" : run.status === "BLOCKED" ? "Prospect Scout is waiting for a connection" : run.status === "FAILED" ? "Prospect Scout failed" : "Prospect Scout is running"}</strong><small>{new Date(run.startedAt).toLocaleString()} {run.status === "SUCCEEDED" ? " · " + run.createdCount + " added, " + run.foundCount + " reviewed" : ""}</small>
          {run.status === "SUCCEEDED" && <button type="button" className="bot-run-details-button" aria-expanded={expandedRuns.includes(run.id)} onClick={() => void toggleRun(run.id)}>{expandedRuns.includes(run.id) ? "Hide prospects" : "View prospects"}</button>}
          {expandedRuns.includes(run.id) && <div className="bot-run-prospects" role="region" aria-label="Prospects from this Scout run">
            {loadingRun === run.id ? <p>Loading prospects…</p> : runErrors[run.id] ? <p className="bot-run-error-detail">{runErrors[run.id]}</p> : (runLeads[run.id] || []).length === 0 ? <p>No saved prospect records could be matched to this run.</p> : <>
              <p className="bot-run-prospect-count">{runLeads[run.id].length} prospect records linked to this run</p>
              {runLeads[run.id].map((lead) => <div className="bot-run-prospect" key={lead.id}>
                <strong>{lead.businessName || "Unnamed business"}</strong>
                <small>{[lead.city, lead.state].filter(Boolean).join(", ") || "Location not recorded"} · {lead.status.replaceAll("_", " ")}</small>
                <div>{lead.website && <a href={lead.website} target="_blank" rel="noreferrer">Website</a>}{lead.phone && <a href={"tel:" + lead.phone}>{lead.phone}</a>}{lead.email && <a href={"mailto:" + lead.email}>{lead.email}</a>}</div>
                <small>{lead.serviceInterest || "Service fit not selected"}</small>
              </div>)}
            </>}
          </div>}
          {run.error && <><button type="button" className="bot-run-details-button" aria-expanded={expandedRuns.includes(run.id)} onClick={() => setExpandedRuns((current) => current.includes(run.id) ? current.filter((id) => id !== run.id) : [...current, run.id])}>View error</button>{expandedRuns.includes(run.id) && <p className="bot-run-error-detail" role="region" aria-label="Run failure details">{run.error}</p>}</>}
        </div>
      </article>)}</div>
      <small className="bot-disclosure">Calls, texts, and customer emails are separate workers and remain off until their provider connections and approved contact rules are configured.</small>
    </>}
  </section>;
}
