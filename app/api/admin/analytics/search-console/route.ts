import { importPKCS8, SignJWT } from "jose";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { withApiObservability } from "@/app/lib/api-observability";

export const dynamic = "force-dynamic";

const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_ROOT = "https://www.googleapis.com/webmasters/v3/sites";

type SearchRow = { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number };
type CachedReport = { expiresAt: number; data: Record<string, unknown> };

let cachedReport: CachedReport | undefined;
let cachedAccessToken: { token: string; expiresAt: number } | undefined;

function config() {
  const clientEmail = process.env.GOOGLE_SEARCH_CONSOLE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.GOOGLE_SEARCH_CONSOLE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  const property = process.env.GOOGLE_SEARCH_CONSOLE_PROPERTY?.trim() || "sc-domain:coachplus.academy";
  if (!clientEmail || !privateKey) return null;
  return { clientEmail, privateKey, property };
}

async function getAccessToken(clientEmail: string, privateKey: string) {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const signingKey = await importPKCS8(privateKey, "RS256");
  const assertion = await new SignJWT({ scope: SEARCH_CONSOLE_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(clientEmail)
    .setAudience(TOKEN_URL)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(signingKey);

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("GOOGLE_TOKEN_FAILED");
  const tokenData = await response.json() as { access_token: string; expires_in?: number };
  cachedAccessToken = {
    token: tokenData.access_token,
    expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
  };
  return tokenData.access_token;
}

async function querySearchConsole(
  accessToken: string,
  property: string,
  startDate: string,
  endDate: string,
  dimensions: string[] = [],
): Promise<SearchRow[]> {
  const url = `${API_ROOT}/${encodeURIComponent(property)}/searchAnalytics/query`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ startDate, endDate, dimensions, rowLimit: 10, type: "web" }),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(response.status === 403 || response.status === 404 ? "GOOGLE_PROPERTY_ACCESS" : "GOOGLE_QUERY_FAILED");
  }
  const result = await response.json() as { rows?: SearchRow[] };
  return result.rows ?? [];
}

async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const googleConfig = config();
    if (!googleConfig) {
      return NextResponse.json(
        { code: "NOT_CONFIGURED", message: "Search Console access is not configured yet." },
        { status: 503 },
      );
    }
    if (cachedReport && cachedReport.expiresAt > Date.now()) {
      return NextResponse.json(cachedReport.data, { headers: { "Cache-Control": "private, max-age=60" } });
    }

    const end = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const start = new Date(end.getTime() - 27 * 24 * 60 * 60 * 1000);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);
    const accessToken = await getAccessToken(googleConfig.clientEmail, googleConfig.privateKey);
    const [totalsRows, queries, pages] = await Promise.all([
      querySearchConsole(accessToken, googleConfig.property, startDate, endDate),
      querySearchConsole(accessToken, googleConfig.property, startDate, endDate, ["query"]),
      querySearchConsole(accessToken, googleConfig.property, startDate, endDate, ["page"]),
    ]);
    const total = totalsRows[0] ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 };
    const data = {
      startDate,
      endDate,
      totals: {
        clicks: total.clicks,
        impressions: total.impressions,
        ctr: total.ctr,
        position: total.position,
      },
      queries,
      pages,
    };
    cachedReport = { data, expiresAt: Date.now() + 5 * 60 * 1000 };
    return NextResponse.json(data, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "GOOGLE_PROPERTY_ACCESS") {
      return NextResponse.json(
        { message: "Google could not access this Search Console property. Check that the service account has access and that the property name is correct." },
        { status: 502 },
      );
    }
    console.error("Search Console report request failed", code || "UNKNOWN");
    return NextResponse.json(
      { message: "Google Search Console is temporarily unavailable. Please try again." },
      { status: 502 },
    );
  }
}

export const GET = withApiObservability("GET /api/admin/analytics/search-console", handleGET);
