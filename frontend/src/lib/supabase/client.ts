"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SupabaseConfig } from "./config";
import { supabaseCookieOptions } from "./cookie-options";

// Uses the official cookie-backed browser client. Never stores tokens in
// manually managed browser storage. isSingleton is off so each mount uses its
// own validated configuration.
export function createBrowserSupabase(config: SupabaseConfig): SupabaseClient {
  const secure = typeof window !== "undefined" && window.location.protocol === "https:";
  return createBrowserClient(config.url, config.publishableKey, {
    cookieOptions: supabaseCookieOptions(secure),
    isSingleton: false,
  });
}
