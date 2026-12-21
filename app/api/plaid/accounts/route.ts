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
      include: { accounts: { orderBy: { name: "asc" } } },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      connections: connections.map(({ id, institutionName, createdAt, accounts }) => ({
        id,
        institutionName,
        createdAt,
        accounts: accounts.map(({ id: accountRecordId, name, officialName, mask, type, subtype, currentBalance, availableBalance, currencyCode, unofficialCurrencyCode, lastSyncedAt }) => ({
          id: accountRecordId,
          name,
          officialName,
          mask,
          type,
          subtype,
          currentBalance,
          availableBalance,
          currencyCode,
          unofficialCurrencyCode,
          lastSyncedAt,
        })),
      })),
    });
  } catch {
    return NextResponse.json({ error: "Unable to load connected bank accounts." }, { status: 500 });
  }
}
