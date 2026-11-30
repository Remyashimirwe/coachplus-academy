import { SeverityNumber, type Logger } from "@opentelemetry/api-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import type { Instrumentation } from "next";
import type { PostHog } from "posthog-node";
import { getUserFromRequest } from "@/app/lib/auth";

let posthogClient: PostHog | null = null;
let loggerProvider: LoggerProvider | null = null;
let posthogLogger: Logger | null = null;

export function getPostHogLogger() {
  return posthogLogger;
}

export async function flushPostHogLogs() {
  await loggerProvider?.forceFlush().catch(() => {});
}

export { SeverityNumber };

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

  if (!token || !host) {
    if (process.env.NODE_ENV !== "production") {
      if (!token) {
        console.warn(
          "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN is configured",
        );
      }
      if (!host) {
        console.warn(
          "NEXT_PUBLIC_POSTHOG_HOST variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_HOST is configured",
        );
      }
    }
    return;
  }

  loggerProvider = new LoggerProvider({
    resource: resourceFromAttributes({
      "service.name": "coachplus-academy",
      "deployment.environment": process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    }),
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: new URL("/i/v1/logs", host).toString(),
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          timeoutMillis: 2000,
        }),
      }),
    ],
  });
  posthogLogger = loggerProvider.getLogger("coachplus-posthog-logs");

  const { PostHog } = await import("posthog-node");
  posthogClient = new PostHog(token, {
    host,
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
    enableExceptionAutocapture: true,
  });
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const headers = request.headers;
  const requestId =
    headers["x-request-id"] ?? headers["X-Request-ID"] ?? crypto.randomUUID();
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "unknown";
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String(error.digest)
      : undefined;

  if (posthogClient) {
    const requestHeaders = new Headers();
    for (const [name, value] of Object.entries(headers)) {
      if (typeof value === "string") requestHeaders.set(name, value);
      else if (Array.isArray(value)) requestHeaders.set(name, value.join(", "));
    }

    // Prefer the verified session identity. The tracing header stitches browser
    // requests to PostHog, but it is client-controlled and only a fallback.
    const user = await getUserFromRequest(
      new Request("http://localhost", { headers: requestHeaders }),
    ).catch(() => null);
    const tracingDistinctId = requestHeaders.get("x-posthog-distinct-id");
    const distinctId = user?.id ? String(user.id) : tracingDistinctId;

    if (distinctId) posthogClient.captureException(error, { distinctId });
    else posthogClient.captureException(error);
    await posthogClient.flush().catch(() => {});
  }

  console.error(
    JSON.stringify({
      event: "next_request_error",
      requestId: Array.isArray(requestId) ? requestId[0] : requestId,
      route: context.routePath,
      method: request.method,
      routerType: context.routeType,
      category: "uncaught_request_error",
      code,
      digest,
    }),
  );
};
