import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { decryptCreditReport } from "@/lib/credit-report-crypto";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: { reportId: string } };

async function getOwnerId() {
  const session = await getServerSession(authOptions);
  if (!session?.user || !session.user.email || !["OWNER", "ADMIN"].includes(session.user.role)) return null;
  await prisma.chandlerOwner.upsert({
    where: { id: session.user.id },
    create: { id: session.user.id, email: session.user.email, name: session.user.name },
    update: { email: session.user.email, name: session.user.name },
  });
  return session.user.id;
}

export async function GET(_request: Request, { params }: RouteContext) {
  const ownerId = await getOwnerId();
  if (!ownerId) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  let report: Awaited<ReturnType<typeof prisma.creditReport.findFirst>>;
  try {
    report = await prisma.creditReport.findFirst({ where: { id: params.reportId, ownerId } });
  } catch {
    return NextResponse.json({ error: "Unable to load this report." }, { status: 500 });
  }
  if (!report) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  let content: Buffer;
  try {
    content = decryptCreditReport(report);
  } catch {
    return NextResponse.json({ error: "Unable to decrypt this report. Check that the original encryption key is configured." }, { status: 503 });
  }
  try {
    await prisma.auditEvent.create({
      data: { actorId: ownerId, action: "CREDIT_REPORT_DOWNLOADED", resourceType: "CreditReport", resourceId: report.id },
    });
  } catch {
    return NextResponse.json({ error: "Unable to record this report download." }, { status: 500 });
  }
  const day = report.reportDate?.toISOString().slice(0, 10) ?? report.createdAt.toISOString().slice(0, 10);
  const pdfBytes = new Uint8Array(content.byteLength);
  pdfBytes.set(content);
  return new Response(pdfBytes.buffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="credit-report-${day}.pdf"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const ownerId = await getOwnerId();
  if (!ownerId) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  try {
    const deleted = await prisma.$transaction(async (tx) => {
      const report = await tx.creditReport.findFirst({ where: { id: params.reportId, ownerId }, select: { id: true } });
      if (!report) return false;
      await tx.auditEvent.create({
        data: { actorId: ownerId, action: "CREDIT_REPORT_DELETED", resourceType: "CreditReport", resourceId: report.id },
      });
      await tx.creditReport.delete({ where: { id: report.id } });
      return true;
    });
    if (!deleted) return NextResponse.json({ error: "Report not found." }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ error: "Unable to delete this report." }, { status: 500 });
  }
}
