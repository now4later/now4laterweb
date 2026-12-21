import { NextResponse } from "next/server";
import { getOwnerApiSession } from "@/lib/owner-api";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const allowedStatuses = new Set(["NEW", "QUALIFIED", "CONTACTED", "FOLLOW_UP", "WON", "NOT_FIT"]);
const text = (value: unknown, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const safeUrl = (value: unknown) => {
  const candidate = text(value, 500);
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate.startsWith("http://") || candidate.startsWith("https://") ? candidate : `https://${candidate}`);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.toString() : null;
  } catch { return null; }
};

export async function GET() {
  if (!await getOwnerApiSession()) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  const leads = await prisma.lead.findMany({ orderBy: { updatedAt: "desc" }, take: 100 });
  return NextResponse.json({ leads });
}

export async function POST(request: Request) {
  const session = await getOwnerApiSession();
  if (!session) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Enter the prospect details and try again." }, { status: 400 }); }
  const businessName = text(body.businessName, 160);
  if (!businessName) return NextResponse.json({ error: "Business name is required." }, { status: 400 });

  const lead = await prisma.lead.create({
    data: {
      businessName,
      name: text(body.name, 160) || null,
      website: safeUrl(body.website),
      city: text(body.city, 100) || null,
      state: text(body.state, 80) || null,
      email: text(body.email, 254) || null,
      phone: text(body.phone, 40) || null,
      source: text(body.source, 120) || "Owner added",
      sourceUrl: safeUrl(body.sourceUrl),
      serviceInterest: text(body.serviceInterest, 120) || null,
      notes: text(body.notes, 3000) || null,
      status: "NEW",
    },
  });
  await prisma.auditEvent.create({ data: { actorId: session.user.id, action: "lead.created", resourceType: "Lead", resourceId: lead.id, details: { businessName } } });
  return NextResponse.json({ lead }, { status: 201 });
}

export async function PATCH(request: Request) {
  const session = await getOwnerApiSession();
  if (!session) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid update." }, { status: 400 }); }
  const id = text(body.id, 100);
  const status = text(body.status, 40);
  if (!id || !allowedStatuses.has(status)) return NextResponse.json({ error: "Choose a valid pipeline stage." }, { status: 400 });
  const lead = await prisma.lead.update({ where: { id }, data: { status } });
  await prisma.auditEvent.create({ data: { actorId: session.user.id, action: "lead.status_updated", resourceType: "Lead", resourceId: lead.id, details: { status } } });
  return NextResponse.json({ lead });
}
