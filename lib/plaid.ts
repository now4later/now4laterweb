const PLAID_HOSTS = {
  sandbox: "https://sandbox.plaid.com",
  development: "https://development.plaid.com",
  production: "https://production.plaid.com",
} as const;

type PlaidEnvironment = keyof typeof PLAID_HOSTS;

export class PlaidSetupError extends Error {}

export class PlaidRequestError extends Error {
  constructor(public readonly errorCode: string) {
    super("Plaid request failed");
  }
}

export function getPlaidEnvironment(): PlaidEnvironment {
  const environment = process.env.PLAID_ENV;
  if (!environment || !Object.hasOwn(PLAID_HOSTS, environment)) {
    throw new PlaidSetupError("Set PLAID_ENV to sandbox, development, or production.");
  }
  return environment as PlaidEnvironment;
}

export function requirePlaidSetup() {
  const clientId = process.env.PLAID_CLIENT_ID;
  const secret = process.env.PLAID_SECRET;
  const environment = getPlaidEnvironment();
  if (!clientId || !secret) throw new PlaidSetupError("Plaid server credentials are not configured.");
  if (environment !== "sandbox" && !process.env.PLAID_REDIRECT_URI) {
    throw new PlaidSetupError("Set PLAID_REDIRECT_URI and register it in the Plaid Dashboard.");
  }
  return { clientId, secret, environment };
}

export async function plaidRequest<T>(path: string, payload: Record<string, unknown>): Promise<T> {
  const { clientId, secret, environment } = requirePlaidSetup();
  const response = await fetch(`${PLAID_HOSTS[environment]}/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Plaid-Version": "2020-09-14",
    },
    body: JSON.stringify({ client_id: clientId, secret, ...payload }),
    cache: "no-store",
  });

  const result = await response.json().catch(() => null) as { error_code?: string } | null;
  if (!response.ok || !result) throw new PlaidRequestError(result?.error_code ?? "UNKNOWN_ERROR");
  return result as T;
}
