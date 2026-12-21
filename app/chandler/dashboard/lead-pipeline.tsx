"use client";

import { FormEvent, useEffect, useState } from "react";

type Lead = {
  id: string;
  businessName: string | null;
  name: string | null;
  website: string | null;
  city: string | null;
  state: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  sourceUrl: string | null;
  serviceInterest: string | null;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

const statuses = ["NEW", "QUALIFIED", "CONTACTED", "FOLLOW_UP", "WON", "NOT_FIT"];
const labels: Record<string, string> = { NEW: "New", QUALIFIED: "Qualified", CONTACTED: "Contacted", FOLLOW_UP: "Follow up", WON: "Won", NOT_FIT: "Not a fit" };
const initial = { businessName: "", website: "", city: "", state: "", name: "", email: "", phone: "", source: "", sourceUrl: "", serviceInterest: "", notes: "" };

export default function LeadPipeline() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [form, setForm] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("ALL");

  async function load() {
    setLoading(true);
    try {
      const response = await fetch("/api/chandler/leads", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load prospects.");
      setLeads(data.leads);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load prospects."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function addLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/chandler/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save prospect.");
      setLeads((current) => [data.lead, ...current]);
      setForm(initial);
      setMessage(`${data.lead.businessName} added to the pipeline.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save prospect."); }
    finally { setSaving(false); }
  }

  async function updateStatus(id: string, status: string) {
    setMessage("");
    try {
      const response = await fetch("/api/chandler/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update the prospect.");
      setLeads((current) => current.map((lead) => lead.id === id ? data.lead : lead));
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update the prospect."); }
  }

  const shown = filter === "ALL" ? leads : leads.filter((lead) => lead.status === filter);
  const today = new Date().toLocaleDateString();
  const addedToday = leads.filter((lead) => new Date(lead.createdAt).toLocaleDateString() === today).length;

  return <section className="dashboard-panel lead-pipeline" id="lead-pipeline">
    <div className="panel-heading"><div><div className="eyebrow">SALES & MARKETING</div><h2>Prospect pipeline</h2></div><span className="panel-icon">↗</span></div>
    <p>Keep each business, its source, the NOW4LATER service that may fit, and the next pipeline stage together. Outreach stays for your review.</p>
    <div className="lead-summary"><strong>{addedToday}</strong><span>added today</span><strong>{leads.length}</strong><span>recent prospects shown</span><span className="lead-target-note">100/day is the target; automatic research is not connected yet.</span></div>

    <details className="lead-add-details">
      <summary>＋ Add a prospect</summary>
      <form className="lead-form" onSubmit={addLead}>
        <label>Business name *<input required maxLength={160} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} /></label>
        <label>Website<input placeholder="https://" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} /></label>
        <label>City<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
        <label>State / region<input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></label>
        <label>Contact name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Phone<input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
        <label>Service fit<select value={form.serviceInterest} onChange={(e) => setForm({ ...form, serviceInterest: e.target.value })}><option value="">Choose later</option><option>Website or digital services</option><option>AI sales assistant or bot</option><option>Customer support assistant</option><option>Lead generation system</option><option>More than one service</option></select></label>
        <label>Where you found them<input value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} /></label>
        <label>Source link<input placeholder="https://" value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} /></label>
        <label className="lead-form-wide">Notes<textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        <button className="secondary-button lead-save" disabled={saving}>{saving ? "Saving…" : "Add to pipeline"}</button>
      </form>
    </details>

    <div className="lead-list-heading"><h3>Recent prospects</h3><label>Show <select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="ALL">All stages</option>{statuses.map((status) => <option value={status} key={status}>{labels[status]}</option>)}</select></label></div>
    {message && <p className="lead-message" role="status">{message}</p>}
    {loading ? <p className="lead-empty">Loading prospects…</p> : shown.length === 0 ? <p className="lead-empty">No prospects here yet. Add a prospect above to start the pipeline.</p> : <div className="lead-list">{shown.map((lead) => <article className="lead-row" key={lead.id}>
      <div className="lead-row-main"><strong>{lead.businessName || lead.name || "Unnamed business"}</strong><small>{[lead.city, lead.state].filter(Boolean).join(", ") || "Location not recorded"}{lead.website ? ` · ${lead.website}` : ""}</small><small>{lead.serviceInterest || "Service fit not selected"}{lead.source ? ` · Found via ${lead.source}` : ""}</small>{lead.notes && <p>{lead.notes}</p>}</div>
      <div className="lead-row-contact">{lead.name && <span>{lead.name}</span>}{lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a>}{lead.phone && <span>{lead.phone}</span>}{lead.sourceUrl && <a href={lead.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a>}</div>
      <label className="lead-status-label">Stage<select value={lead.status} onChange={(e) => void updateStatus(lead.id, e.target.value)}>{statuses.map((status) => <option value={status} key={status}>{labels[status]}</option>)}</select></label>
    </article>)}</div>}
    <small className="lead-footnote">CHANDLER does not automatically contact prospects. Add only business details you have a lawful basis to use.</small>
  </section>;
}
