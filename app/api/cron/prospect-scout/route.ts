import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const botKey = "prospect-scout";
const metros = [
  ["Denver", "Colorado", "39.7392,-104.9903,50"], ["Phoenix", "Arizona", "33.4484,-112.0740,50"],
  ["Seattle", "Washington", "47.6062,-122.3321,50"], ["Austin", "Texas", "30.2672,-97.7431,50"],
  ["Atlanta", "Georgia", "33.7490,-84.3880,50"], ["Chicago", "Illinois", "41.8781,-87.6298,50"],
  ["Miami", "Florida", "25.7617,-80.1918,50"], ["Nashville", "Tennessee", "36.1627,-86.7816,50"],
  ["Charlotte", "North Carolina", "35.2271,-80.8431,50"], ["Columbus", "Ohio", "39.9612,-82.9988,50"],
  ["Tampa", "Florida", "27.9506,-82.4572,50"], ["Portland", "Oregon", "45.5152,-122.6784,50"],
  ["Minneapolis", "Minnesota", "44.9778,-93.2650,50"], ["San Diego", "California", "32.7157,-117.1611,50"],
  ["Las Vegas", "Nevada", "36.1699,-115.1398,50"], ["Boston", "Massachusetts", "42.3601,-71.0589,50"],
  ["Detroit", "Michigan", "42.3314,-83.0458,50"], ["Baltimore", "Maryland", "39.2904,-76.6122,50"],
  ["Salt Lake City", "Utah", "40.7608,-111.8910,50"], ["Kansas City", "Missouri", "39.0997,-94.5786,50"],
  ["San Antonio", "Texas", "29.4241,-98.4936,50"], ["Orlando", "Florida", "28.5383,-81.3792,50"],
  ["Sacramento", "California", "38.5816,-121.4944,50"], ["Indianapolis", "Indiana", "39.7684,-86.1581,50"],
  ["Pittsburgh", "Pennsylvania", "40.4406,-79.9959,50"], ["New Orleans", "Louisiana", "29.9511,-90.0715,50"],
  ["Cleveland", "Ohio", "41.4993,-81.6944,50"], ["San Jose", "California", "37.3382,-121.8863,50"],
  ["Raleigh", "North Carolina", "35.7796,-78.6382,50"], ["Milwaukee", "Wisconsin", "43.0389,-87.9065,50"],
];
const categories = [
  "roofing_contractor", "insurance_agency", "car_dealer", "plumber", "real_estate_agency",
  "dentist", "auto_repair", "hair_salon", "accounting", "law_firm",
];

type Listing = {
  title?: string;
  url?: string;
  domain?: string;
  phone?: string;
  email?: string;
  place_id?: string;
  feature_id?: string;
  address?: string;
  address_info?: { city?: string; region?: string };
  check_url?: string;
  contact_info?: { emails?: string[]; phones?: string[] };
};

function stableSourceId(item: Listing) {
  if (item.place_id) return `dataforseo:${item.place_id}`;
  if (item.feature_id) return `dataforseo:${item.feature_id}`;
  const identity = `${item.title ?? ""}|${item.address ?? ""}`.toLowerCase().replace(/[^a-z0-9|]/g, "");
  return `dataforseo:${createHash("sha256").update(identity).digest("hex")}`;
}

function cleanUrl(value?: string) {
  if (!value) return null;
  try {
    const parsed = new URL(value.startsWith("http://") || value.startsWith("https://") ? value : `https://${value}`);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch { return null; }
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Scheduled bot authorization failed." }, { status: 401 });
  }

  const run = await prisma.botRun.create({ data: { botKey, status: "RUNNING" } });
  const login = process.env.DATAFORSEO_LOGIN;
  const password = process.env.DATAFORSEO_PASSWORD;
  if (!login || !password) {
    await prisma.botRun.update({ where: { id: run.id }, data: {
      status: "BLOCKED", finishedAt: new Date(), summary: "Prospect Scout is set up but waiting for its business-data provider connection.",
      error: "Connect the business-data provider credentials in the secure project environment before scouting can run.",
    } });
    return NextResponse.json({ status: "BLOCKED", bot: botKey });
  }

  try {
    const day = Math.floor(Date.now() / 86_400_000);
    const [city, state, locationCoordinate] = metros[day % metros.length];
    const categoryOffset = (day * 5) % categories.length;
    const searchCategories = Array.from({ length: 5 }, (_, index) => categories[(categoryOffset + index) % categories.length]);
    const response = await fetch("https://api.dataforseo.com/v3/business_data/business_listings/search/live", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([{ categories: searchCategories, location_coordinate: locationCoordinate, limit: 250 }]),
      signal: AbortSignal.timeout(45_000),
      cache: "no-store",
    });
    if (!response.ok) {
      const providerBody = (await response.text()).replace(/(authorization|password|login|token)\\s*[:=]\\s*[^,\\s}]+/gi, "$1=[redacted]").slice(0, 600);
      throw new Error(`Business-data provider returned HTTP ${response.status}. Provider response: ${providerBody || "No response body returned."}`);
    }
    const payload = await response.json();
    const task = payload?.tasks?.[0];
    if (!task || task.status_code !== 20000) throw new Error(task?.status_message || "Business-data search did not complete.");
    const items: Listing[] = task.result?.[0]?.items ?? [];
    const candidates = items.filter((item) => item.title);
    const possibleIds = candidates.map(stableSourceId);
    const existing = possibleIds.length ? await prisma.lead.findMany({ where: { sourceRecordId: { in: possibleIds } }, select: { sourceRecordId: true } }) : [];
    const existingIds = new Set(existing.map((lead) => lead.sourceRecordId));
    const newCandidates = candidates.filter((item) => !existingIds.has(stableSourceId(item))).slice(0, 100);
    const data = newCandidates.map((item) => {
      const candidateWebsite = cleanUrl(item.url);
      const website = /(^|\.)((facebook|instagram|linkedin|tiktok|x)\.com)$/i.test(item.domain ?? "") ? null : candidateWebsite;
      const email = item.email ?? item.contact_info?.emails?.[0] ?? null;
      const cityName = item.address_info?.city || city;
      const regionName = item.address_info?.region || state;
      return {
        sourceRecordId: stableSourceId(item),
        businessName: item.title!.slice(0, 160),
        website,
        city: cityName.slice(0, 100),
        state: regionName.slice(0, 80),
        phone: (item.phone ?? item.contact_info?.phones?.[0] ?? null)?.slice(0, 40) ?? null,
        email: email?.slice(0, 254) ?? null,
        source: "DataForSEO Business Listings",
        sourceUrl: cleanUrl(item.check_url),
        serviceInterest: website ? "AI sales assistant or bot" : "Website or digital services",
        status: "NEW",
        notes: website ? "Scout found a public business listing. Review the business site and bot fit." : "Scout found a business listing with no website URL returned. Verify before outreach.",
      };
    });

    const created = data.length ? await prisma.lead.createMany({ data, skipDuplicates: true }) : { count: 0 };
    const savedLeads = data.length ? await prisma.lead.findMany({ where: { sourceRecordId: { in: data.map((item) => item.sourceRecordId) } }, select: { id: true } }) : [];
    const summary = `${created.count} new prospects added from ${city}, ${state}; ${items.length} listings reviewed.`;
    await prisma.botRun.update({ where: { id: run.id }, data: {
      status: "SUCCEEDED", finishedAt: new Date(), foundCount: items.length, createdCount: created.count, summary,
      details: { city, state, categories: searchCategories, duplicateCount: Math.max(0, data.length - created.count), leadIds: savedLeads.map((lead) => lead.id) },
    } });
    return NextResponse.json({ status: "SUCCEEDED", found: items.length, created: created.count, summary });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 800) : "Prospect Scout failed.";
    await prisma.botRun.update({ where: { id: run.id }, data: { status: "FAILED", finishedAt: new Date(), error: message, summary: "Prospect Scout did not finish." } });
    return NextResponse.json({ status: "FAILED", bot: botKey, error: message }, { status: 200 });
  }
}
