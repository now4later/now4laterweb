import { NextResponse } from "next/server";
import { getOwnerApiSession } from "@/lib/owner-api";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getOwnerApiSession();
  if (!session) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  try {
    const connections = await prisma.bankConnection.findMany({
      where: { linkedById: session.user.id },
      select: { id: true },
    });
    const connectionIds = connections.map((connection) => connection.id);
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 30);
    const transactions = connectionIds.length
      ? await prisma.bankTransaction.findMany({
          where: { connectionId: { in: connectionIds }, transactionDate: { gte: since }, pending: false },
          select: { amount: true, currencyCode: true },
        })
      : [];

    const summaries = new Map<string, { currencyCode: string; moneyOut: number; moneyIn: number; count: number }>();
    for (const transaction of transactions) {
      const currencyCode = transaction.currencyCode && /^[A-Z]{3}$/.test(transaction.currencyCode)
        ? transaction.currencyCode
        : "USD";
      const summary = summaries.get(currencyCode) ?? { currencyCode, moneyOut: 0, moneyIn: 0, count: 0 };
      if (transaction.amount > 0) summary.moneyOut += transaction.amount;
      if (transaction.amount < 0) summary.moneyIn += Math.abs(transaction.amount);
      summary.count += 1;
      summaries.set(currencyCode, summary);
    }

    return NextResponse.json({ days: 30, summaries: [...summaries.values()] });
  } catch {
    return NextResponse.json({ error: "Unable to load the transaction summary." }, { status: 500 });
  }
}
