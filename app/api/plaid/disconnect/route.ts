import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptBankAccessToken } from "@/lib/bank-token-crypto";
import { getOwnerApiSession } from "@/lib/owner-api";
import { plaidRequest, PlaidRequestError, PlaidSetupError } from "@/lib/plaid";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ connectionId: z.string().min(1).max(100) });

export async function POST(request: Request) {
  const session = await getOwnerApiSession();
  if (!session) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Select a valid bank connection." }, { status: 400 });

  try {
    const connection = await prisma.bankConnection.findFirst({
      where: { id: parsed.data.connectionId, linkedById: session.user.id },
    });
    if (!connection) return NextResponse.json({ error: "Bank connection not found." }, { status: 404 });

    const accessToken = decryptBankAccessToken({
      ciphertext: connection.accessTokenCiphertext,
      iv: connection.accessTokenIv,
      authTag: connection.accessTokenAuthTag,
    });
    await plaidRequest("item/remove", { access_token: accessToken });
    await prisma.bankConnection.delete({ where: { id: connection.id } });
    return NextResponse.json({ disconnected: true });
  } catch (error) {
    if (error instanceof PlaidSetupError) return NextResponse.json({ error: error.message }, { status: 503 });
    if (error instanceof PlaidRequestError) return NextResponse.json({ error: "Plaid could not revoke this connection. Local account data was kept." }, { status: 502 });
    return NextResponse.json({ error: "Unable to disconnect this bank." }, { status: 500 });
  }
}
