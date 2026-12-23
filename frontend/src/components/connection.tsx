"use client";

import { useEffect, useState } from "react";

const labels = {
  checking: "Checking connection…",
  connected: "Backend connected",
  unavailable: "Backend unavailable. Reload to check again.",
};

// DATA_CONTRACTS §9.2 ConnectionSnapshot: exactly one boolean field.
function isConnectionSnapshot(value: unknown): value is { connected: boolean } {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    "connected" in value &&
    typeof (value as { connected: unknown }).connected === "boolean"
  );
}

export function Connection() {
  const [state, setState] = useState<keyof typeof labels>("checking");

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    let active = true;

    async function check() {
      try {
        const response = await fetch("/api/connection", {
          headers: { "Contract-Version": "2.2.0" },
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          signal: controller.signal,
        });
        const contentType = response.headers
          .get("content-type")
          ?.split(";")[0]
          .trim()
          .toLowerCase();
        if (
          response.status !== 200 ||
          response.headers.get("contract-version") !== "2.2.0" ||
          response.headers.get("cache-control") !== "no-store" ||
          contentType !== "application/json"
        ) {
          throw new Error("Unexpected connection response");
        }
        const text = await response.text();
        if (text.length > 1024) throw new Error("Connection response too large");
        const data: unknown = JSON.parse(text);
        const connected = isConnectionSnapshot(data) && data.connected === true;
        if (active) setState(connected ? "connected" : "unavailable");
      } catch {
        if (active) setState("unavailable");
      } finally {
        clearTimeout(timer);
      }
    }

    void check();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="connection"
      data-state={state}
    >
      {labels[state]}
    </div>
  );
}
