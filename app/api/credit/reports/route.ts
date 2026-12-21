import { CreditReportSource } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { encryptCreditReport } from "@/lib/credit-report-crypto";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const maxFileBytes = 4 * 1024 * 1024;
const sourceSchema = z.nativeEnum(CreditReportSource);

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

export async function GET() {
  const ownerId = await getOwnerId();
  if (!ownerId) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  try {
    const reports = await prisma.creditReport.findMany({
      where: { ownerId },
      select: { id: true, source: true, reportDate: true, fileSizeBytes: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ reports }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Unable to load your saved reports." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const ownerId = await getOwnerId();
  if (!ownerId) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxFileBytes + 256 * 1024) {
    return NextResponse.json({ error: "The PDF must be 4 MB or smaller." }, { status: 413 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Upload a PDF report file." }, { status: 400 });
  const file = form.get("file");
  const source = sourceSchema.safeParse(form.get("source"));
  const reportDateValue = form.get("reportDate");
  const reportDateText = typeof reportDateValue === "string" ? reportDateValue : "";
  const parsedReportDate = reportDateText ? new Date(`${reportDateText}T00:00:00.000Z`) : null;

  if (!file || typeof file === "string") return NextResponse.json({ error: "Choose a PDF report file." }, { status: 400 });
  if (!source.success) return NextResponse.json({ error: "Choose a valid report source." }, { status: 400 });
  if (file.size < 8 || file.size > maxFileBytes) {
    return NextResponse.json({ error: "The PDF must be between 8 bytes and 4 MB." }, { status: 400 });
  }
  if (reportDateText && (!/^\d{4}-\d{2}-\d{2}$/.test(reportDateText) || !parsedReportDate || Number.isNaN(parsedReportDate.getTime()) || parsedReportDate.toISOString().slice(0, 10) !== reportDateText)) {
    return NextResponse.json({ error: "Enter the report date as a valid date." }, { status: 400 });
  }

  const originalContent = Buffer.from(await file.arrayBuffer());
  if (originalContent.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return NextResponse.json({ error: "This file does not appear to be a PDF." }, { status: 400 });
  }

  try {
    const encrypted = encryptCreditReport(originalContent);
    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.creditReport.create({
        data: {
          ownerId,
          source: source.data,
          reportDate: parsedReportDate,
          fileSizeBytes: originalContent.byteLength,
          encryptedContent: encrypted.encryptedContent,
          encryptionIv: encrypted.encryptionIv,
          encryptionAuthTag: encrypted.encryptionAuthTag,
        },
        select: { id: true, source: true, reportDate: true, fileSizeBytes: true, createdAt: true },
      });
      await tx.auditEvent.create({
        data: { actorId: ownerId, action: "CREDIT_REPORT_UPLOADED", resourceType: "CreditReport", resourceId: created.id },
      });
      return created;
    });
    return NextResponse.json({ report }, { status: 201, headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not securely save this report. Check the encryption setup and database." }, { status: 503 });
  }
}
