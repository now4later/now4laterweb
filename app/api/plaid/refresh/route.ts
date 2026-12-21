import { NextResponse } from "next/server";
import { decryptBankAccessToken } from "@/lib/bank-token-crypto";
import { getOwnerApiSession } from "@/lib/owner-api";
import { plaidRequest, PlaidRequestError, PlaidSetupError } from "@/lib/plaid";
import { syncPlaidTransactions } from "@/lib/plaid-transactions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AccountsResponse = {
  accounts: Array<{
    account_id: string;
    balances: {
      current: number | null;
      available: number | null;
      iso_currency_code: string | null;
      unofficial_currency_code: string | null;
    };
  }>;
};

export async function POST() {
  const session = await getOwnerApiSession();
  if (!session) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  try {
    const connections = await prisma.bankConnection.findMany({
      where: { linkedById: session.user.id },
      include: { accounts: { select: { id: true, accountId: true } } },
    });
    const refreshedAt = new Date();

    for (const connection of connections) {
      const accessToken = decryptBankAccessToken({
        ciphertext: connection.accessTokenCiphertext,
        iv: connection.accessTokenIv,
        authTag: connection.accessTokenAuthTag,
      });
      const result = await plaidRequest<AccountsResponse>("accounts/get", { access_token: accessToken });
      const selectedByPlaidId = new Map(result.accounts.map((account) => [account.account_id, account]));

      await prisma.$transaction(async (tx) => {
        for (const account of connection.accounts) {
          const latest = selectedByPlaidId.get(account.accountId);
          if (!latest) continue;
          await tx.bankAccount.update({
            where: { id: account.id },
            data: {
              currentBalance: latest.balances.current,
              availableBalance: latest.balances.available,
              currencyCode: latest.balances.iso_currency_code,
              unofficialCurrencyCode: latest.balances.unofficial_currency_code,
              lastSyncedAt: refreshedAt,
            },
          });
        }
      });
      await syncPlaidTransactions(connection.id, accessToken);
    }

    return NextResponse.json({ refreshedAt });
  } catch (error) {
    if (error instanceof PlaidSetupError) return NextResponse.json({ error: error.message }, { status: 503 });
    if (error instanceof PlaidRequestError) return NextResponse.json({ error: "Plaid could not refresh account details." }, { status: 502 });
    return NextResponse.json({ error: "Unable to refresh account details." }, { status: 500 });
  }
}
