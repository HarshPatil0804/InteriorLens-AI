import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  agentRules: false,
  experimental: { cpus: 1, agentUpgrade: false, agentFeedback: false },
};

export default config;
