"use client";

import { useEffect } from "react";

export function AnalyticsBeacon() {
  useEffect(() => {
    const path = window.location.pathname || "/";

    void fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_type: "page_view", path }),
      keepalive: true,
    }).catch(() => {
      // Privacy-friendly analytics should never interrupt browsing
    });
  }, []);

  return null;
}
