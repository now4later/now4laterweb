"use client";

import { useCallback, useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";

type BankAccount = {
  id: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  type: string | null;
  subtype: string | null;
  currentBalance: number | null;
  availableBalance: number | null;
  currencyCode: string | null;
  unofficialCurrencyCode: string | null;
  lastSyncedAt: string;
};

type BankConnection = {
  id: string;
  institutionName: string | null;
  createdAt: string;
  accounts: BankAccount[];
};

type TransactionSummary = { currencyCode: string; moneyOut: number; moneyIn: number; count: number };

function currencyLabel(currencyCode: string | null, unofficialCurrencyCode: string | null) {
  const code = currencyCode ?? unofficialCurrencyCode;
  return code && /^[A-Z]{3}$/.test(code) ? code : "USD";
}

function formatMoney(value: number | null, currency: string) {
  if (value === null) return "—";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

export default function BankConnections() {
  const [connections, setConnections] = useState<BankConnection[]>([]);
  const [transactionSummaries, setTransactionSummaries] = useState<TransactionSummary[]>([]);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [receivedRedirectUri, setReceivedRedirectUri] = useState<string | undefined>();
  const [shouldOpenLink, setShouldOpenLink] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const loadConnections = useCallback(async () => {
    const response = await fetch("/api/plaid/accounts", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Unable to load bank accounts.");
    setConnections(data.connections as BankConnection[]);
    if (data.connections.length > 0) {
      const transactionResponse = await fetch("/api/plaid/transactions", { cache: "no-store" });
      const transactionData = await transactionResponse.json();
      if (transactionResponse.ok) setTransactionSummaries(transactionData.summaries as TransactionSummary[]);
    } else {
      setTransactionSummaries([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const oauthState = new URLSearchParams(window.location.search).get("oauth_state_id");
    if (oauthState) {
      const savedLinkToken = window.sessionStorage.getItem("chandler_plaid_link_token");
      if (savedLinkToken) {
        setLinkToken(savedLinkToken);
        setReceivedRedirectUri(window.location.href);
        setShouldOpenLink(true);
      } else {
        setMessage("Plaid returned from your bank, but this Link session expired. Start Connect bank again.");
      }
    }

    void loadConnections()
      .catch((error: unknown) => {
        if (active && error instanceof Error) setMessage(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadConnections]);

  const handleSuccess = useCallback(async (publicToken: string | null, metadata: { institution?: { institution_id?: string; name?: string } | null; accounts?: Array<{ id: string }> }) => {
    if (!publicToken) {
      window.sessionStorage.removeItem("chandler_plaid_link_token");
      setMessage("Plaid did not return a connection token. Please start Connect bank again.");
      setBusy(false);
      setShouldOpenLink(false);
      return;
    }
    setBusy(true);
    setMessage("Saving your selected account access securely…");
    try {
      const response = await fetch("/api/plaid/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicToken,
          institutionId: metadata.institution?.institution_id ?? null,
          institutionName: metadata.institution?.name ?? null,
          selectedAccountIds: (metadata.accounts ?? []).map((account) => account.id),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save the selected account.");
      window.sessionStorage.removeItem("chandler_plaid_link_token");
      window.history.replaceState(null, "", window.location.pathname);
      setReceivedRedirectUri(undefined);
      setLinkToken(null);
      await loadConnections();
      setMessage(data.transactionsSynced
        ? `Connected ${data.accountCount} selected account${data.accountCount === 1 ? "" : "s"}.`
        : "Bank connected. The 30-day transaction summary is still loading; you can refresh it shortly.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to finish connecting the bank.");
    } finally {
      setBusy(false);
      setShouldOpenLink(false);
    }
  }, [loadConnections]);

  const { open, ready } = usePlaidLink({
    token: linkToken,
    receivedRedirectUri,
    onSuccess: handleSuccess,
    onExit: () => {
      window.sessionStorage.removeItem("chandler_plaid_link_token");
      setBusy(false);
      setShouldOpenLink(false);
    },
  });

  useEffect(() => {
    if (shouldOpenLink && ready) {
      setShouldOpenLink(false);
      open();
    }
  }, [shouldOpenLink, ready, open]);

  async function beginConnection() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/plaid/link-token", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to start Plaid Link.");
      window.sessionStorage.setItem("chandler_plaid_link_token", data.linkToken);
      setReceivedRedirectUri(undefined);
      setLinkToken(data.linkToken as string);
      setShouldOpenLink(true);
    } catch (error) {
      setBusy(false);
      setMessage(error instanceof Error ? error.message : "Unable to start the bank connection.");
    }
  }

  async function refreshBalances() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/plaid/refresh", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to refresh bank details.");
      await loadConnections();
      setMessage("Account details and the transaction summary were refreshed from Plaid.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to refresh bank details.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect(connectionId: string) {
    if (!window.confirm("Disconnect this bank and remove its account details from CHANDLER?")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/plaid/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to disconnect the bank.");
      await loadConnections();
      setMessage("Bank disconnected and saved account details removed from CHANDLER.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to disconnect the bank.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dashboard-panel" aria-labelledby="bank-connections-heading">
      <div className="panel-heading"><div><div className="eyebrow">BUSINESS FINANCES</div><h2 id="bank-connections-heading">Bank accounts</h2></div><span className="panel-icon">$</span></div>
      <p>Connect a NOW4LATER checking or savings account through Plaid. You choose which accounts to share. CHANDLER can view balances and transactions; it cannot move money.</p>
      <div className="panel-footer">
        <button type="button" className="system-link" onClick={beginConnection} disabled={busy || !ready && Boolean(linkToken)}>
          {busy ? "Working…" : "Connect bank"}
        </button>
        {connections.length > 0 && <button type="button" className="system-link" onClick={refreshBalances} disabled={busy}>Refresh accounts and summary</button>}
        {loading && <span>Loading connected accounts…</span>}
      </div>
      {message && <p role="status" className="bank-status-message">{message}</p>}
      {connections.map((connection) => <div className="bank-connection" key={connection.id}>
        <div className="section-heading"><h3>{connection.institutionName ?? "Connected bank"}</h3><button type="button" className="system-link" onClick={() => disconnect(connection.id)} disabled={busy}>Disconnect</button></div>
        <div className="systems-grid">
          {connection.accounts.map((account) => {
            const currency = currencyLabel(account.currencyCode, account.unofficialCurrencyCode);
            return <article className="system-card" key={account.id}>
              <div className="system-card-top"><span className="system-number">{account.mask ? `••${account.mask}` : "ACCOUNT"}</span><span className="system-status">Read only</span></div>
              <h3>{account.name}</h3><p>{account.subtype ?? account.type ?? "Bank account"}</p>
              <strong>{formatMoney(account.currentBalance, currency)}</strong>
              <p>Available: {formatMoney(account.availableBalance, currency)}</p>
              <small>Last retrieved {new Date(account.lastSyncedAt).toLocaleString()}</small>
            </article>;
          })}
        </div>
      </div>)}
      {transactionSummaries.length > 0 && <div className="bank-connection">
        <h3>Business transactions · last 30 days</h3>
        <div className="stats-grid">
          {transactionSummaries.map((summary) => <div className="stat-card" key={summary.currencyCode}>
            <span>{summary.currencyCode} · money in</span><strong>{formatMoney(summary.moneyIn, summary.currencyCode)}</strong>
            <small>Money out: {formatMoney(summary.moneyOut, summary.currencyCode)} · {summary.count} posted transactions</small>
          </div>)}
        </div>
        <small>Summary uses selected accounts only. CHANDLER does not store merchant descriptions or card/account numbers.</small>
      </div>}
      <small>Bank access is read-only. Marketing funding and customer payments require separate, confirmed setups.</small>
    </section>
  );
}
