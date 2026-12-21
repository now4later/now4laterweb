import { NextResponse } from "next/server";
import { getOwnerApiSession } from "@/lib/owner-api";
import { plaidRequest, PlaidRequestError, PlaidSetupError, requirePlaidSetup } from "@/lib/plaid";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LinkTokenResponse = { link_token: string; expiration: string };

export async function POST() {
  const session = await getOwnerApiSession();
  if (!session) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  try {
    const { environment } = requirePlaidSetup();
    const payload: Record<string, unknown> = {
      client_name: "NOW4LATER CHANDLER",
      user: { client_user_id: session.user.id },
      products: ["transactions"],
      transactions: { days_requested: 30 },
      country_codes: ["US"],
      language: "en",
      account_filters: { depository: { account_subtypes: ["checking", "savings"] } },
    };
    if (environment !== "sandbox") payload.redirect_uri = process.env.PLAID_REDIRECT_URI;

    const result = await plaidRequest<LinkTokenResponse>("link/token/create", payload);
    return NextResponse.json({ linkToken: result.link_token, expiration: result.expiration });
  } catch (error) {
    if (error instanceof PlaidSetupError) return NextResponse.json({ error: error.message }, { status: 503 });
    if (error instanceof PlaidRequestError) return NextResponse.json({ error: "Plaid could not start the bank connection. Check the Plaid environment and product access." }, { status: 502 });
    return NextResponse.json({ error: "Unable to start the bank connection." }, { status: 500 });
  }
}
