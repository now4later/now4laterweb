import { prisma } from "@/lib/prisma";
import { plaidRequest } from "@/lib/plaid";

type PlaidTransaction = {
  transaction_id: string;
  account_id: string;
  amount: number;
  date: string;
  personal_finance_category?: { primary?: string | null; detailed?: string | null } | null;
  pending: boolean;
  iso_currency_code?: string | null;
};

type TransactionsSyncResponse = {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: Array<{ transaction_id: string }>;
  next_cursor: string;
  has_more: boolean;
};

function transactionData(transaction: PlaidTransaction) {
  return {
    accountId: transaction.account_id,
    amount: transaction.amount,
    transactionDate: new Date(`${transaction.date}T00:00:00.000Z`),
    categoryPrimary: transaction.personal_finance_category?.primary ?? null,
    categoryDetailed: transaction.personal_finance_category?.detailed ?? null,
    pending: transaction.pending,
    currencyCode: transaction.iso_currency_code ?? null,
  };
}

export async function syncPlaidTransactions(connectionId: string, accessToken: string) {
  const [connection, selectedAccounts] = await Promise.all([
    prisma.bankConnection.findUnique({ where: { id: connectionId }, select: { transactionsCursor: true } }),
    prisma.bankAccount.findMany({ where: { connectionId }, select: { accountId: true } }),
  ]);
  if (!connection) throw new Error("Bank connection not found.");
  const selectedAccountIds = new Set(selectedAccounts.map((account) => account.accountId));
  let cursor = connection.transactionsCursor ?? undefined;
  let hasMore = true;

  while (hasMore) {
    const result = await plaidRequest<TransactionsSyncResponse>("transactions/sync", {
      access_token: accessToken,
      ...(cursor ? { cursor } : {}),
    });
    const changed = [...result.added, ...result.modified].filter((transaction) => selectedAccountIds.has(transaction.account_id));

    await prisma.$transaction(async (tx) => {
      for (const transaction of changed) {
        const data = transactionData(transaction);
        await tx.bankTransaction.upsert({
          where: { connectionId_transactionId: { connectionId, transactionId: transaction.transaction_id } },
          update: data,
          create: { connectionId, transactionId: transaction.transaction_id, ...data },
        });
      }
      if (result.removed.length > 0) {
        await tx.bankTransaction.deleteMany({
          where: {
            connectionId,
            transactionId: { in: result.removed.map((transaction) => transaction.transaction_id) },
          },
        });
      }
      await tx.bankConnection.update({ where: { id: connectionId }, data: { transactionsCursor: result.next_cursor } });
    });
    cursor = result.next_cursor;
    hasMore = result.has_more;
  }

  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);
  await prisma.bankTransaction.deleteMany({ where: { connectionId, transactionDate: { lt: cutoff } } });
}
