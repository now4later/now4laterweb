import { NextResponse } from "next/server";
import { getOwnerApiSession } from "@/lib/owner-api";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!await getOwnerApiSession()) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  const [runs, leadCountToday] = await Promise.all([
    prisma.botRun.findMany({ orderBy: { startedAt: "desc" }, take: 10 }),
    prisma.lead.count({ where: { createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) }, source: "DataForSEO Business Listings" } }),
  ]);
  const sourceConnected = Boolean(process.env.DATAFORSEO_LOGIN && process.env.DATAFORSEO_PASSWORD);
  const scheduleSecured = Boolean(process.env.CRON_SECRET);
  return NextResponse.json({
    prospectScout: {
      status: sourceConnected && scheduleSecured ? "READY" : "BLOCKED",
      sourceConnected,
      scheduleSecured,
      leadsToday: leadCountToday,
      target: 100,
    },
    runs,
  });
}
