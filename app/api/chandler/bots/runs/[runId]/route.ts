import { NextResponse } from "next/server";
import { getOwnerApiSession } from "@/lib/owner-api";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  if (!await getOwnerApiSession()) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  const { runId } = await params;
  const run = await prisma.botRun.findUnique({ where: { id: runId } });
  if (!run || run.botKey !== "prospect-scout") return NextResponse.json({ error: "Prospect Scout run not found." }, { status: 404 });
  const details = run.details && typeof run.details === "object" && !Array.isArray(run.details) ? run.details as Record<string, unknown> : {};
  const leadIds = Array.isArray(details.leadIds) ? details.leadIds.filter((id): id is string => typeof id === "string") : [];
  const select = { id: true, businessName: true, website: true, city: true, state: true, email: true, phone: true, status: true, serviceInterest: true };
  let leads = leadIds.length ? await prisma.lead.findMany({ where: { id: { in: leadIds } }, orderBy: { createdAt: "asc" }, select }) : [];
  if (!leads.length && typeof details.city === "string" && typeof details.state === "string" && run.finishedAt) {
    leads = await prisma.lead.findMany({ where: { source: "DataForSEO Business Listings", city: details.city, state: details.state, createdAt: { gte: run.startedAt, lte: run.finishedAt } }, orderBy: { createdAt: "asc" }, select, take: 150 });
  }
  return NextResponse.json({ run: { id: run.id, summary: run.summary, startedAt: run.startedAt, foundCount: run.foundCount, createdCount: run.createdCount }, leads });
}
