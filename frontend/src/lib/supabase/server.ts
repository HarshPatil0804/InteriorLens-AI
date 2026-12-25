import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { SupabaseConfig } from "./config";
import { supabaseCookieOptions } from "./cookie-options";

// Official Next.js SSR server client. In Server Components cookie writes can
// fail; the proxy performs refreshes, so setAll failures are ignored there.
export async function createServerSupabase(
  config: SupabaseConfig,
  options: { secure?: boolean } = {},
): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(config.url, config.publishableKey, {
    cookieOptions: supabaseCookieOptions(options.secure === true),
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options: cookieOptions } of cookiesToSet) {
            store.set(name, value, cookieOptions);
          }
        } catch {
          // Server Components cannot write cookies; the proxy owns refresh writes.
        }
      },
    },
  });
}
