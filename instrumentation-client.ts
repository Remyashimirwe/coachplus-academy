import posthog from "posthog-js";

const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

if (token && host) {
  posthog.init(token, {
    api_host: host,
    defaults: "2026-08-30",
    capture_pageview: "history_change",
    capture_pageleave: true,
    capture_exceptions: true,
    tracing_headers: [window.location.hostname],
    debug: process.env.NODE_ENV === "development",
    before_send: (event) => {
      const currentUrl = event.properties?.$current_url;
      if (typeof currentUrl !== "string") return event;
      try {
        const url = new URL(currentUrl);
        if (
          /^\/(?:(?:en|fr)\/)?(?:admin|teacher|student|login|setup-password|set-password|accept-invite|reset-password|forgot-password)(\/|$)/.test(
            url.pathname,
          )
        ) {
          if (["$pageview", "$pageleave", "$autocapture", "$snapshot"].includes(event.event)) {
            return null;
          }
          const properties = { ...event.properties };
          delete properties.$current_url;
          delete properties.$pathname;
          return { ...event, properties };
        }
        for (const key of ["email", "token", "code", "otp"]) url.searchParams.delete(key);
        if (url.toString() !== currentUrl) {
          return { ...event, properties: { ...event.properties, $current_url: url.toString() } };
        }
      } catch {
        return null;
      }
      return event;
    },
  });
} else if (process.env.NODE_ENV === "development") {
  if (!token) {
    console.error(
      "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN is configured",
    );
  }

  if (!host) {
    console.error(
      "NEXT_PUBLIC_POSTHOG_HOST variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_HOST is configured",
    );
  }
}
