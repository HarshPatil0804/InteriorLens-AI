import type { NextConfig } from "next";

const baseSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const securityHeaders = [
  { key: "Referrer-Policy", value: "same-origin" },
  ...baseSecurityHeaders,
  // Restricts framing, base URLs, plugins and forms without blocking Next.js
  // scripts or the configured Supabase origin used by the browser client.
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
];

const config: NextConfig = {
  distDir: process.env.INTERIORLENS_NEXT_DIST_DIR || ".next",
  devIndicators: false,
  poweredByHeader: false,
  agentRules: false,
  experimental: { cpus: 1, agentUpgrade: false, agentFeedback: false },
  async headers() {
    return [
      // The confirm route sets its own per-request nonce CSP. Excluding it from
      // the global rule keeps the static header from replacing that policy.
      { source: "/((?!auth/confirm).*)", headers: securityHeaders },
      {
        source: "/auth/confirm",
        headers: [
          // "origin" sends only scheme/host/port as Referer, never the
          // token-bearing path or query, and lets native form POSTs send the
          // real Origin header. "no-referrer" would make them send Origin: null.
          { key: "Referrer-Policy", value: "origin" },
          { key: "Cache-Control", value: "private, no-store" },
          ...baseSecurityHeaders,
        ],
      },
    ];
  },
};

export default config;
