"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type CreditReportSource = "IDENTITYIQ" | "ANNUAL_CREDIT_REPORT" | "OTHER";
type CreditReport = {
  id: string;
  source: CreditReportSource;
  reportDate: string | null;
  fileSizeBytes: number;
  createdAt: string;
};

const sourceLabels: Record<CreditReportSource, string> = {
  IDENTITYIQ: "IdentityIQ",
  ANNUAL_CREDIT_REPORT: "AnnualCreditReport.com",
  OTHER: "Other source",
};

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : "Date not provided";
}

export default function PersonalCreditReports() {
  const [reports, setReports] = useState<CreditReport[]>([]);
  const [source, setSource] = useState<CreditReportSource>("IDENTITYIQ");
  const [reportDate, setReportDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const loadReports = useCallback(async () => {
    const response = await fetch("/api/credit/reports", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Unable to load saved reports.");
    setReports(data.reports as CreditReport[]);
  }, []);

  useEffect(() => {
    let active = true;
    void loadReports().catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Unable to load saved reports.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [loadReports]);

  async function uploadReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!file) {
      setMessage("Choose a PDF credit report first.");
      return;
    }
    setBusy(true);
    setMessage("");
    const formData = new FormData();
    formData.set("file", file);
    formData.set("source", source);
    formData.set("reportDate", reportDate);
    try {
      const response = await fetch("/api/credit/reports", { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to securely save this report.");
      setFile(null);
      setReportDate("");
      setSource("IDENTITYIQ");
      formElement.reset();
      await loadReports();
      setMessage("Report saved encrypted. It has not been analyzed or sent to an AI service.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save this report.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteReport(reportId: string) {
    if (!window.confirm("Delete this saved credit report from CHANDLER?")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/credit/reports/${encodeURIComponent(reportId)}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to delete this report.");
      await loadReports();
      setMessage("Report deleted from CHANDLER.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to delete this report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dashboard-panel credit-report-panel" aria-labelledby="personal-credit-heading">
      <div className="panel-heading"><div><div className="eyebrow">PERSONAL CREDIT</div><h2 id="personal-credit-heading">Your credit reports</h2></div><span className="panel-icon">CR</span></div>
      <p>Upload your own PDF report. CHANDLER encrypts it before saving and keeps it private to your owner account. This upload does not connect to IdentityIQ or send the report to an AI service.</p>
      <form className="credit-report-form" onSubmit={uploadReport}>
        <label>Report source
          <select value={source} onChange={(event) => setSource(event.target.value as CreditReportSource)} disabled={busy}>
            <option value="IDENTITYIQ">IdentityIQ</option>
            <option value="ANNUAL_CREDIT_REPORT">AnnualCreditReport.com</option>
            <option value="OTHER">Other source</option>
          </select>
        </label>
        <label>Report date (if shown)
          <input type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} disabled={busy} />
        </label>
        <label className="credit-file-field">PDF report (4 MB max)
          <input type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} disabled={busy} />
        </label>
        <button type="submit" className="system-link credit-upload-button" disabled={busy || !file}>{busy ? "Working…" : "Save my report securely"}</button>
      </form>
      {message && <p role="status" className="credit-report-message">{message}</p>}
      <div className="credit-report-list">
        <h3>Saved reports</h3>
        {loading ? <p>Loading saved reports…</p> : reports.length === 0 ? <p>No reports saved.</p> : reports.map((report) => (
          <article className="credit-report-row" key={report.id}>
            <div><strong>{sourceLabels[report.source]}</strong><small>Report date: {formatDate(report.reportDate)} · Saved {new Date(report.createdAt).toLocaleString()} · {(report.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB</small></div>
            <div className="credit-report-actions">
              <a className="system-link" href={`/api/credit/reports/${encodeURIComponent(report.id)}`}>Download PDF</a>
              <button type="button" className="system-link" onClick={() => deleteReport(report.id)} disabled={busy}>Delete</button>
            </div>
          </article>
        ))}
      </div>
      <small>Keep your report source and date. Only you can open or delete reports in this section.</small>
    </section>
  );
}
