import posthog from "posthog-js";

const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

if (token && host) {
  posthog.init(token, {
    api_host: host,
    defaults: "2026-08-30",
    capture_pageview: "history_change",
    capture_pageleave: true,
    autocapture: false,
    before_send: (event) => {
      const currentUrl = event.properties?.$current_url;
      if (typeof currentUrl !== "string") return event;
      try {
        const url = new URL(currentUrl);
        if (/^\/(?:(?:en|fr)\/)?(?:admin|teacher|student|login|setup-password|set-password|accept-invite|reset-password|forgot-password)(\/|$)/.test(url.pathname)) {
          return null;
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
}
