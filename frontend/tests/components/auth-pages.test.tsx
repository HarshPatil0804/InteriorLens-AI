import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  redirect: vi.fn(),
  cookies: vi.fn(),
  createServerSupabase: vi.fn(),
  createBrowserSupabase: vi.fn(),
  fetchBackendIdentity: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
  redirect: mocks.redirect,
}));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: mocks.createServerSupabase }));
vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabase: mocks.createBrowserSupabase }));
vi.mock("@/lib/auth/backend", () => ({ fetchBackendIdentity: mocks.fetchBackendIdentity }));

import AuthErrorPage from "@/app/auth/error/page";
import CheckEmailPage from "@/app/check-email/page";
import ForgotPasswordPage from "@/app/forgot-password/page";
import ResetPasswordPage from "@/app/reset-password/page";
import SignInPage from "@/app/sign-in/page";
import SignUpPage from "@/app/sign-up/page";
import WorkspacePage from "@/app/workspace/page";

const URL = "https://project-ref.supabase.co";
const KEY = "sb_publishable_test_key_1234567890";
const USER_ID = "3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f";
const SESSION_ID = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const RECOVERY_COOKIE = "il-recovery";

function configure() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", KEY);
}

function unconfigure() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
}

function params(values: Record<string, string> = {}) {
  return Promise.resolve(values);
}

function sessionClient(overrides: Record<string, unknown> = {}) {
  return {
    auth: {
      getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: USER_ID, session_id: SESSION_ID } }, error: null }),
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: "header.payload.signature", user: { id: USER_ID } } },
        error: null,
      }),
      ...overrides,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  configure();
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  mocks.cookies.mockResolvedValue({ getAll: () => [], set: vi.fn() });
  mocks.createBrowserSupabase.mockReturnValue({
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
  });
  mocks.redirect.mockImplementation((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("authentication pages", () => {
  test("sign-in page fails closed and shows the provider-unavailable state when unconfigured", async () => {
    unconfigure();
    render(await SignInPage({ searchParams: params() }));
    expect(screen.getByRole("heading", { name: "Sign in to your workspace" })).toBeTruthy();
    expect(document.querySelector('[data-state="unavailable"]')?.textContent).toContain("Authentication is not available");
    expect(document.querySelector("form")).toBeNull();
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  test("sign-in page renders an accessible form with a disabled Google control", async () => {
    render(await SignInPage({ searchParams: params() }));
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    const google = screen.getByRole("button", { name: "Continue with Google" }) as HTMLButtonElement;
    expect(google.disabled).toBe(true);
    expect(screen.getByText("Google sign-in is not configured yet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Forgot password?" }).getAttribute("href")).toBe("/forgot-password");
    expect(screen.getByRole("link", { name: "Create account" }).getAttribute("href")).toBe("/sign-up");
    expect(mocks.createBrowserSupabase).toHaveBeenCalledWith({ url: URL, publishableKey: KEY });
  });

  test("sign-in page shows expired-session and signed-out notices", async () => {
    render(await SignInPage({ searchParams: params({ reason: "session-expired", next: "/workspace" }) }));
    expect(screen.getByRole("alert").textContent).toContain("Your session has expired");
    cleanup();
    render(await SignInPage({ searchParams: params({ reason: "signed-out" }) }));
    expect(screen.getByText(/You have been signed out/)).toBeTruthy();
  });

  test("sign-in page discards external next destinations", async () => {
    const auth = { signInWithPassword: vi.fn().mockResolvedValue({ error: null }) };
    mocks.createBrowserSupabase.mockReturnValue({ auth });
    render(await SignInPage({ searchParams: params({ next: "https://evil.invalid/steal" }) }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "owner@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-horse-battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/workspace"));
    expect(mocks.replace.mock.calls[0][0]).not.toContain("evil.invalid");
  });

  test("sign-up and forgot-password pages fail closed when unconfigured", async () => {
    unconfigure();
    render(await SignUpPage());
    expect(document.querySelector('[data-state="unavailable"]')?.textContent).toContain("Authentication is not available");
    expect(document.querySelector("form")).toBeNull();
    cleanup();
    render(await ForgotPasswordPage());
    expect(document.querySelector('[data-state="unavailable"]')?.textContent).toContain("Authentication is not available");
    expect(document.querySelector("form")).toBeNull();
  });

  test("sign-up page renders the registration form when configured", async () => {
    render(await SignUpPage());
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByLabelText("Confirm password")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Continue with Google" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("check-email page shows the confirmation status screen", async () => {
    render(await CheckEmailPage());
    const status = document.querySelector('[data-state="check-email"]');
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.textContent).toContain("Open the confirmation link");
    expect(screen.getByRole("link", { name: "Go to sign in" }).getAttribute("href")).toBe("/sign-in");
  });

  test("auth error page renders only allowlisted reasons and never reflects input", async () => {
    render(await AuthErrorPage({ searchParams: params({ reason: "link-expired" }) }));
    expect(screen.getByRole("heading", { name: "This link has expired" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Request a new link" }).getAttribute("href")).toBe("/forgot-password");
    cleanup();
    render(await AuthErrorPage({ searchParams: params({ reason: "<script>provider-private-detail</script>" }) }));
    expect(screen.getByRole("heading", { name: "Authentication error" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("provider-private-detail");
    expect(document.body.textContent).not.toContain("<script>");
  });
});

describe("reset-password page", () => {
  test("fails closed when unconfigured or without a recovery session", async () => {
    unconfigure();
    render(await ResetPasswordPage());
    expect(document.querySelector('[data-state="unavailable"]')?.textContent).toContain("Authentication is not available");
    expect(mocks.createServerSupabase).not.toHaveBeenCalled();
    cleanup();

    configure();
    mocks.cookies.mockResolvedValue({ getAll: () => [], set: vi.fn() });
    render(await ResetPasswordPage());
    expect(screen.getByRole("alert").textContent).toContain("This reset link is invalid or has expired");
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(mocks.createServerSupabase).not.toHaveBeenCalled();
  });

  test("shows the password form only for a recovery marker bound to the verified session", async () => {
    mocks.cookies.mockResolvedValue({
      getAll: () => [
        { name: "sb-project-auth-token", value: "value" },
        { name: RECOVERY_COOKIE, value: SESSION_ID },
      ],
      set: vi.fn(),
    });
    mocks.createServerSupabase.mockResolvedValue(sessionClient());
    render(await ResetPasswordPage());
    expect(screen.getByLabelText("New password")).toBeTruthy();
    expect(screen.getByLabelText("Confirm new password")).toBeTruthy();
    expect(mocks.createServerSupabase).toHaveBeenCalledWith({ url: URL, publishableKey: KEY });
  });

  test("rejects a normal authenticated session that has no matching recovery marker", async () => {
    // A valid signed-in session without a recovery cookie never opens the reset form.
    mocks.cookies.mockResolvedValue({
      getAll: () => [{ name: "sb-project-auth-token", value: "value" }],
      set: vi.fn(),
    });
    render(await ResetPasswordPage());
    expect(screen.getByRole("alert").textContent).toContain("This reset link is invalid or has expired");
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(mocks.createServerSupabase).not.toHaveBeenCalled();
    cleanup();

    // A marker for another session, or a malformed marker, is also rejected.
    for (const marker of ["11111111-1111-4111-8111-111111111111", "not-a-uuid", ""]) {
      mocks.cookies.mockResolvedValue({
        getAll: () => [
          { name: "sb-project-auth-token", value: "value" },
          { name: RECOVERY_COOKIE, value: marker },
        ],
        set: vi.fn(),
      });
      mocks.createServerSupabase.mockResolvedValue(sessionClient());
      render(await ResetPasswordPage());
      expect(screen.getByRole("alert").textContent).toContain("This reset link is invalid or has expired");
      expect(document.querySelector('input[type="password"]')).toBeNull();
      cleanup();
    }
  });

  test("rejects an invalid recovery session even with a marker", async () => {
    mocks.cookies.mockResolvedValue({
      getAll: () => [
        { name: "sb-project-auth-token", value: "value" },
        { name: RECOVERY_COOKIE, value: SESSION_ID },
      ],
      set: vi.fn(),
    });
    mocks.createServerSupabase.mockResolvedValue(
      sessionClient({ getClaims: vi.fn().mockResolvedValue({ data: { claims: null }, error: { message: "invalid" } }) }),
    );
    render(await ResetPasswordPage());
    expect(screen.getByRole("alert").textContent).toContain("This reset link is invalid or has expired");
  });
});

describe("protected workspace page", () => {
  test("redirects unauthenticated access to sign-in with a safe reason", async () => {
    unconfigure();
    await expect(WorkspacePage()).rejects.toThrow("NEXT_REDIRECT:/sign-in?next=%2Fworkspace&reason=unavailable");
  });

  test("redirects when the session cannot be verified or has expired", async () => {
    mocks.createServerSupabase.mockResolvedValue(
      sessionClient({ getClaims: vi.fn().mockResolvedValue({ data: { claims: null }, error: { message: "expired" } }) }),
    );
    await expect(WorkspacePage()).rejects.toThrow("NEXT_REDIRECT:/sign-in?next=%2Fworkspace&reason=session-expired");

    mocks.createServerSupabase.mockResolvedValue(
      sessionClient({ getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) }),
    );
    await expect(WorkspacePage()).rejects.toThrow("NEXT_REDIRECT:/sign-in?next=%2Fworkspace&reason=session-expired");

    mocks.createServerSupabase.mockResolvedValue(sessionClient());
    mocks.fetchBackendIdentity.mockResolvedValue({ status: "unauthenticated" });
    await expect(WorkspacePage()).rejects.toThrow("NEXT_REDIRECT:/sign-in?next=%2Fworkspace&reason=session-expired");
  });

  test("renders verified identity from FastAPI and a sign-out form without tokens", async () => {
    mocks.createServerSupabase.mockResolvedValue(sessionClient());
    mocks.fetchBackendIdentity.mockResolvedValue({
      status: "authenticated",
      user: { id: USER_ID, email: "owner@example.test" },
    });
    render(await WorkspacePage());
    expect(mocks.fetchBackendIdentity).toHaveBeenCalledWith("header.payload.signature");
    expect(screen.getByRole("heading", { name: "Your workspace" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Signed in" })).toBeTruthy();
    expect(document.body.textContent).toContain("owner@example.test");
    expect(document.body.textContent).toContain(USER_ID);
    expect(document.body.textContent).not.toContain("header.payload.signature");
    const form = document.querySelector('form[action="/auth/signout"]');
    expect(form?.getAttribute("method")).toBe("post");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  test("does not show workspace identity data when FastAPI verification is unavailable", async () => {
    mocks.createServerSupabase.mockResolvedValue(sessionClient());
    mocks.fetchBackendIdentity.mockResolvedValue({ status: "unavailable" });
    render(await WorkspacePage());
    const status = document.querySelector('[data-state="backend-unavailable"]');
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.textContent).toContain("Workspace temporarily unavailable");
    expect(document.body.textContent).not.toContain("owner@example.test");
    expect(document.querySelector('form[action="/auth/signout"]')).toBeTruthy();
  });
});
