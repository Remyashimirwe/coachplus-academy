import { NextResponse } from "next/server";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { withApiObservability } from "@/app/lib/api-observability";

export const dynamic = "force-dynamic";

type QueryResponse = { columns?: string[]; results?: unknown[][] };
type CachedReport = { expiresAt: number; data: Record<string, unknown> };

let cachedReport: CachedReport | undefined;

async function runHogQL(host: string, projectId: string, apiKey: string, query: string) {
  const response = await fetch(`${host}/api/projects/${encodeURIComponent(projectId)}/query/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query, name: "CoachPlus website analytics" } }),
    cache: "no-store",
  });

  if (response.status === 401 || response.status === 403) throw new Error("POSTHOG_KEY_OR_SCOPE");
  if (!response.ok) throw new Error("POSTHOG_QUERY_FAILED");
  return await response.json() as QueryResponse;
}

function firstRow(result: QueryResponse) {
  const columns = result.columns ?? [];
  const values = result.results?.[0] ?? [];
  return Object.fromEntries(columns.map((column, index) => [column, values[index]]));
}

function resultRows(result: QueryResponse) {
  const columns = result.columns ?? [];
  return (result.results ?? []).map((values) =>
    Object.fromEntries(columns.map((column, index) => [column, values[index]])),
  );
}

async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const apiKey = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
    const projectId = process.env.POSTHOG_PROJECT_ID?.trim() || "778127";
    const host = (process.env.POSTHOG_API_HOST?.trim() || "https://us.posthog.com").replace(/\/$/, "");
    if (!apiKey) {
      return NextResponse.json(
        { code: "NOT_CONFIGURED", message: "PostHog read access is not configured yet." },
        { status: 503 },
      );
    }
    if (cachedReport && cachedReport.expiresAt > Date.now()) {
      return NextResponse.json(cachedReport.data, { headers: { "Cache-Control": "private, max-age=60" } });
    }

    const [summaryResult, pagesResult, referrersResult, dailyResult] = await Promise.all([
      runHogQL(host, projectId, apiKey, `
        SELECT count() AS pageviews, count(DISTINCT distinct_id) AS visitors
        FROM events
        WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 28 DAY
      `),
      runHogQL(host, projectId, apiKey, `
        SELECT ifNull(properties.$pathname, properties.$current_url) AS page, count() AS pageviews
        FROM events
        WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 28 DAY
        GROUP BY page ORDER BY pageviews DESC LIMIT 10
      `),
      runHogQL(host, projectId, apiKey, `
        SELECT properties.$referrer AS referrer, count() AS visits
        FROM events
        WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 28 DAY
          AND properties.$referrer IS NOT NULL AND properties.$referrer != ''
        GROUP BY referrer ORDER BY visits DESC LIMIT 10
      `),
      runHogQL(host, projectId, apiKey, `
        SELECT toDate(timestamp) AS day, count() AS pageviews,
          count(DISTINCT distinct_id) AS visitors
        FROM events
        WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 28 DAY
        GROUP BY day ORDER BY day ASC
      `),
    ]);

    const summary = firstRow(summaryResult);
    const data = {
      pageviews: Number(summary.pageviews ?? 0),
      visitors: Number(summary.visitors ?? 0),
      pages: resultRows(pagesResult),
      referrers: resultRows(referrersResult),
      daily: resultRows(dailyResult),
    };
    cachedReport = { data, expiresAt: Date.now() + 5 * 60 * 1000 };
    return NextResponse.json(data, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "POSTHOG_KEY_OR_SCOPE") {
      return NextResponse.json(
        { message: "PostHog rejected the read key. Check that it is active and has the query:read scope for this project." },
        { status: 502 },
      );
    }
    console.error("PostHog analytics request failed", code || "UNKNOWN");
    return NextResponse.json(
      { message: "PostHog analytics could not be loaded. Please try again." },
      { status: 502 },
    );
  }
}

export const GET = withApiObservability("GET /api/admin/analytics/posthog", handleGET);
