import { NextResponse } from "next/server";
import { getOwnerApiSession } from "@/lib/owner-api";
import { GET as runProspectScout } from "../../../cron/prospect-scout/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  if (!await getOwnerApiSession()) {
    return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  }

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Scheduled worker secret is not configured." }, { status: 503 });
  }

  const request = new Request("https://internal.local/api/cron/prospect-scout", {
    method: "GET",
    headers: { authorization: `Bearer ${secret}` },
  });

  try {
    const result = await runProspectScout(request);
    const payload = await result.json();
    return NextResponse.json(payload, { status: result.status });
  } catch {
    return NextResponse.json({ error: "Prospect Scout could not be started. Check the recent run history." }, { status: 500 });
  }
}
