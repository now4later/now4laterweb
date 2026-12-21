import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import SignOutButton from "./sign-out-button";
import BankConnections from "./bank-connections";
import PersonalCreditReports from "./personal-credit-reports";
import LeadPipeline from "./lead-pipeline";
import BotStatus from "./bot-status";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (!["OWNER", "ADMIN"].includes(session.user.role)) redirect("/portal");
  if (!session.user.email) redirect("/login");
  await prisma.chandlerOwner.upsert({
    where: { id: session.user.id },
    create: { id: session.user.id, email: session.user.email, name: session.user.name },
    update: { email: session.user.email, name: session.user.name },
  });

  const [campaigns, assets, socialAccounts, pendingApprovals, leads, openSupportCases] = await Promise.all([
    prisma.campaign.count(),
    prisma.contentAsset.count(),
    prisma.socialAccount.count(),
    prisma.publishJob.count({ where: { status: "NEEDS_APPROVAL" } }),
    prisma.lead.count({ where: { status: "NEW" } }),
    prisma.supportCase.count({ where: { status: { in: ["NEW", "WAITING_FOR_OWNER", "NEEDS_HUMAN"] } } }),
  ]);

  const stats = [
    { label: "Campaigns", value: campaigns, note: "in CHANDLER" },
    { label: "Content assets", value: assets, note: "in CHANDLER" },
    { label: "Connected accounts", value: socialAccounts, note: "social platforms" },
    { label: "Awaiting approval", value: pendingApprovals, note: "publishing items" },
    { label: "New leads", value: leads, note: "in CHANDLER" },
    { label: "Open support cases", value: openSupportCases, note: "awaiting follow-up" },
  ];

  const systems = [
    {
      number: "01",
      name: "Web Services",
      detail: "NOW4LATER website and client portal",
      status: "Website live",
      connected: false,
      href: "/portal",
      linkLabel: "Open client portal",
    },
    {
      number: "02",
      name: "Lead Systems",
      detail: "Prospecting, customer pipelines, and reporting",
      status: "Not connected",
      connected: true,
      href: null,
      linkLabel: null,
    },
    {
      number: "03",
      name: "Artist Platform",
      detail: "Release planning, promotion, and artist support",
      status: "Planned",
      connected: false,
      href: null,
      linkLabel: null,
    },
  ];

  const workers = [
    { name: "CHANDLER assistant", detail: "Owner calls, daily updates, and business overview", status: "Setup needed" },
    { name: "NOW4LATER marketing", detail: "Brand promotion and campaign preparation", status: "Setup needed" },
    { name: "AI assistants and bots", detail: "Tailored systems for sales, lead follow-up, and customer service", status: "Setup needed" },
    { name: "Website services", detail: "Find businesses that need a website or digital services", status: "Setup needed" },
    { name: "Customer support", detail: "Calls, texts, email, case tracking, and approved fixes", status: "Setup needed" },
    { name: "Personal Credit Repair AI", detail: "Private PDF vault for your reports; analysis and dispute drafts are next", status: "Setup needed" },
    { name: "Business finances", detail: "Read-only account overview; marketing budget target $150 on each 15th and 30th ($300/month)", status: "Setup needed" },
  ];

  const dailyTargets = [
    { value: "100", label: "qualified business leads", detail: "new prospects researched each day" },
    { value: "50", label: "outbound sales calls", detail: "daily call goal, subject to consent and channel rules" },
  ];

  return (
    <main className="dashboard-shell">
      <aside className="sidebar">
        <a className="sidebar-brand" href="/chandler/dashboard" aria-label="CHANDLER overview"><span className="brand-mark">C</span><span><strong>CHANDLER</strong><small>NOW4LATER</small></span></a>
        <div className="sidebar-label">COMMAND CENTER</div>
        <a href="#overview" className="nav-item active"><span className="nav-icon">⌂</span> Overview</a>
        <a href="#systems" className="nav-item"><span className="nav-icon">▦</span> Business systems</a>
        <a href="#lead-pipeline" className="nav-item"><span className="nav-icon">↗</span> Prospects</a>
        <a href="#activity" className="nav-item"><span className="nav-icon">◷</span> Activity & reports</a>
        <div className="sidebar-spacer" />
        <div className="sidebar-owner"><span className="owner-avatar">{session.user.name?.[0] ?? "T"}</span><span><strong>{session.user.name ?? "Owner"}</strong><small>Business owner</small></span></div>
      </aside>

      <div className="dashboard-main">
        <header className="topbar"><span className="topbar-context">Your business at a glance</span><SignOutButton /></header>
        <div className="dashboard-content" id="overview">
          <section className="welcome-row">
            <div><div className="eyebrow">COMMAND CENTER</div><h1>Welcome back, {session.user.name?.split(" ")[0] ?? "Tariq"}.</h1>
              <p className="intro">CHANDLER is ready to oversee your NOW4LATER systems.</p></div>
            <div className="connection-pill"><span className="dot" /> MANUAL MODE</div>
          </section>

          <section className="stats-grid" aria-label="CHANDLER activity counts">
            {stats.map(({ label, value, note }) => <article className="stat-card" key={label}>
              <span>{label}</span><strong>{value}</strong><small>{note}</small>
            </article>)}
          </section>

          <section className="systems-section" id="workers">
            <div className="section-heading"><div><div className="eyebrow">CHANDLER WORKERS</div><h2>Your bots and their work</h2></div><span className="section-note">7 work areas</span></div>
            <p className="intro">This is the private place to see what each bot is working on, what finished, what failed, and what needs your attention. Workers stay marked as setup needed until their live services are connected.</p>
            <div className="systems-grid">
              {workers.map((worker) => <article className="system-card" key={worker.name}>
                <div className="system-card-top"><span className="system-number">BOT</span><span className="system-status"><span className="status-dot" />{worker.status}</span></div>
                <h3>{worker.name}</h3><p>{worker.detail}</p>
              </article>)}
            </div>
          </section>

          <section className="systems-section" id="daily-targets">
            <div className="section-heading"><div><div className="eyebrow">DAILY OPERATING GOALS</div><h2>NOW4LATER prospecting targets</h2></div><span className="section-note">Targets, not live counts</span></div>
            <div className="stats-grid" aria-label="Planned daily prospecting targets">
              {dailyTargets.map((target) => <article className="stat-card" key={target.label}>
                <span>{target.label}</span><strong>{target.value}</strong><small>{target.detail}</small>
              </article>)}
            </div>
          </section>

          <BotStatus />

          <BankConnections />

          <LeadPipeline />

          {["OWNER", "ADMIN"].includes(session.user.role) && <PersonalCreditReports />}

          <section className="systems-section" id="systems">
            <div className="section-heading"><div><div className="eyebrow">YOUR BUSINESS</div><h2>Systems under CHANDLER</h2></div><span className="section-note">3 platforms</span></div>
            <div className="systems-grid">
              {systems.map((system) => <article className="system-card" key={system.number}>
                <div className="system-card-top"><span className="system-number">{system.number}</span><span className={`system-status${system.status === "Website live" ? " status-live" : ""}`}><span className="status-dot" />{system.status}</span></div>
                <h3>{system.name}</h3><p>{system.detail}</p>
                {system.href && system.linkLabel ? <a href={system.href} target="_blank" rel="noreferrer" className="system-link">{system.linkLabel} <span aria-hidden="true">↗</span></a> : <div className="system-coming">More setup needed</div>}
              </article>)}
            </div>
          </section>

          <section className="dashboard-panel" id="activity">
            <div className="panel-heading"><div><div className="eyebrow">ACTIVITY & REPORTS</div><h2>Daily overview</h2></div><span className="panel-icon">◷</span></div>
            <p>Your NOW4LATERWEB client portal is part of this application. Portal reporting can be added here after the owner dashboard is ready.</p>
            <div className="panel-footer"><span className="dot muted-dot" />Portal data remains in its existing tables <span className="footer-divider">·</span> CHANDLER data uses separate tables</div>
          </section>
          <footer className="dashboard-footer">Signed in as {session.user.email}<span>CHANDLER · NOW4LATER</span></footer>
        </div>
      </div>
    </main>
  );
}
