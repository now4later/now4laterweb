import { NextResponse } from "next/server";
import { z } from "zod";
import { encryptBankAccessToken } from "@/lib/bank-token-crypto";
import { getOwnerApiSession } from "@/lib/owner-api";
import { plaidRequest, PlaidRequestError, PlaidSetupError } from "@/lib/plaid";
import { syncPlaidTransactions } from "@/lib/plaid-transactions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  publicToken: z.string().min(10).max(500),
  institutionId: z.string().max(100).nullable().optional(),
  institutionName: z.string().max(200).nullable().optional(),
  selectedAccountIds: z.array(z.string().min(1).max(200)).min(1).max(50),
});

type ExchangeResponse = { access_token: string; item_id: string };
type AccountsResponse = {
  item: { item_id: string; institution_id: string | null };
  accounts: Array<{
    account_id: string;
    name: string;
    official_name: string | null;
    mask: string | null;
    type: string;
    subtype: string | null;
    balances: {
      current: number | null;
      available: number | null;
      iso_currency_code: string | null;
      unofficial_currency_code: string | null;
    };
  }>;
};

export async function POST(request: Request) {
  const session = await getOwnerApiSession();
  if (!session) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  const parsedBody = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) return NextResponse.json({ error: "Plaid did not return a valid bank selection." }, { status: 400 });

  let exchangedAccessToken: string | null = null;
  let connectionSaved = false;
  try {
    const exchange = await plaidRequest<ExchangeResponse>("item/public_token/exchange", {
      public_token: parsedBody.data.publicToken,
    });
    exchangedAccessToken = exchange.access_token;
    const accountsResponse = await plaidRequest<AccountsResponse>("accounts/get", {
      access_token: exchange.access_token,
    });
    const selectedIds = new Set(parsedBody.data.selectedAccountIds);
    const selectedAccounts = accountsResponse.accounts.filter((account) => selectedIds.has(account.account_id));
    if (selectedAccounts.length === 0) {
      await plaidRequest("item/remove", { access_token: exchange.access_token }).catch(() => undefined);
      return NextResponse.json({ error: "No selected checking or savings accounts were returned." }, { status: 422 });
    }

    const encryptedToken = encryptBankAccessToken(exchange.access_token);
    const institutionId = accountsResponse.item.institution_id ?? parsedBody.data.institutionId ?? null;
    const institutionName = parsedBody.data.institutionName ?? null;
    const linkedAt = new Date();

    const saved = await prisma.$transaction(async (tx) => {
      const connection = await tx.bankConnection.upsert({
        where: { itemId: exchange.item_id },
        update: {
          institutionId,
          institutionName,
          accessTokenCiphertext: encryptedToken.ciphertext,
          accessTokenIv: encryptedToken.iv,
          accessTokenAuthTag: encryptedToken.authTag,
          transactionsCursor: null,
          linkedById: session.user.id,
        },
        create: {
          itemId: exchange.item_id,
          institutionId,
          institutionName,
          accessTokenCiphertext: encryptedToken.ciphertext,
          accessTokenIv: encryptedToken.iv,
          accessTokenAuthTag: encryptedToken.authTag,
          linkedById: session.user.id,
        },
      });

      await tx.bankAccount.deleteMany({ where: { connectionId: connection.id } });
      await tx.bankAccount.createMany({
        data: selectedAccounts.map((account) => ({
          accountId: account.account_id,
          connectionId: connection.id,
          name: account.name,
          officialName: account.official_name,
          mask: account.mask,
          type: account.type,
          subtype: account.subtype,
          currentBalance: account.balances.current,
          availableBalance: account.balances.available,
          currencyCode: account.balances.iso_currency_code,
          unofficialCurrencyCode: account.balances.unofficial_currency_code,
          lastSyncedAt: linkedAt,
        })),
      });
      return { connectionId: connection.id, institutionName: connection.institutionName, accountCount: selectedAccounts.length };
    });
    connectionSaved = true;

    let transactionsSynced = false;
    try {
      await syncPlaidTransactions(saved.connectionId, exchange.access_token);
      transactionsSynced = true;
    } catch {
      // Keep the read-only account link; transaction sync can be retried later.
    }
    return NextResponse.json({ connected: true, accountCount: saved.accountCount, transactionsSynced });
  } catch (error) {
    if (exchangedAccessToken && !connectionSaved) {
      await plaidRequest("item/remove", { access_token: exchangedAccessToken }).catch(() => undefined);
    }
    if (error instanceof PlaidSetupError) return NextResponse.json({ error: error.message }, { status: 503 });
    if (error instanceof PlaidRequestError) return NextResponse.json({ error: "Plaid could not finish linking this bank. No account access was saved." }, { status: 502 });
    return NextResponse.json({ error: "Unable to save the selected bank accounts." }, { status: 500 });
  }
}
