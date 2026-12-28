import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { ProviderUnavailable } from "@/components/auth/provider-unavailable";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { SignInForm } from "@/components/auth/sign-in-form";
import { SignUpForm } from "@/components/auth/sign-up-form";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  createBrowserSupabase: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabase: mocks.createBrowserSupabase,
}));

const CONFIG = {
  url: "https://project-ref.supabase.co",
  publishableKey: "sb_publishable_test_key_1234567890",
};

type FakeAuth = {
  signInWithPassword: ReturnType<typeof vi.fn>;
  signUp: ReturnType<typeof vi.fn>;
  signOut: ReturnType<typeof vi.fn>;
  resetPasswordForEmail: ReturnType<typeof vi.fn>;
  updateUser: ReturnType<typeof vi.fn>;
  resend: ReturnType<typeof vi.fn>;
};

function setupAuth(overrides: Partial<Record<keyof FakeAuth, unknown>> = {}): FakeAuth {
  const auth: FakeAuth = {
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    resend: vi.fn().mockResolvedValue({ error: null }),
    ...overrides,
  } as FakeAuth;
  mocks.createBrowserSupabase.mockReturnValue({ auth });
  return auth;
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  vi.clearAllMocks();
  setupAuth();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 303 })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SignInForm", () => {
  test("validates email and password before contacting the provider", () => {
    const auth = setupAuth();
    render(<SignInForm config={CONFIG} nextPath="/workspace" />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("alert").textContent).toBe("Enter a valid email address.");
    fill("Email", "not-an-email");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("alert").textContent).toBe("Enter a valid email address.");
    fill("Email", "owner@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("alert").textContent).toBe("Enter your password.");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Password").getAttribute("aria-describedby")).toBe("signin-error");
  });

  test("shows loading and disabled controls while signing in", async () => {
    setupAuth({ signInWithPassword: vi.fn(() => new Promise(() => {})) });
    render(<SignInForm config={CONFIG} nextPath="/workspace" />);
    fill("Email", "owner@example.test");
    fill("Password", "correct-horse-battery");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const button = await screen.findByRole("button", { name: "Signing in…" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Email") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("Password") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Show password" })).toHaveProperty("disabled", true);
  });

  test("shows a safe message for invalid credentials instead of provider text", async () => {
    const auth = setupAuth({
      signInWithPassword: vi.fn().mockResolvedValue({
        error: { code: "invalid_credentials", status: 400, message: "provider-private-detail" },
      }),
    });
    render(<SignInForm config={CONFIG} nextPath="/workspace" />);
    fill("Email", "owner@example.test");
    fill("Password", "wrong-password");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Email or password is incorrect."));
    expect(document.body.textContent).not.toContain("provider-private-detail");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "owner@example.test", password: "wrong-password" });
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  test.each([
    [{ code: "email_not_confirmed", status: 400 }, "Confirm your email address before signing in."],
    [{ code: "over_request_rate_limit", status: 429 }, "Too many attempts. Wait a minute and try again."],
    [{ name: "AuthRetryableFetchError", status: 0 }, "Authentication is unavailable right now. Try again later."],
  ])("maps provider error %o to a safe message", async (error, expected) => {
    setupAuth({ signInWithPassword: vi.fn().mockResolvedValue({ error }) });
    render(<SignInForm config={CONFIG} nextPath="/workspace" />);
    fill("Email", "owner@example.test");
    fill("Password", "some-password");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(expected));
  });

  test("navigates to an allowlisted internal destination after a valid sign-in", async () => {
    const auth = setupAuth({ signInWithPassword: vi.fn().mockResolvedValue({ error: null }) });
    render(<SignInForm config={CONFIG} nextPath="/workspace" />);
    fill("Email", " owner@example.test ");
    fill("Password", "correct-horse-battery");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/workspace"));
    expect(mocks.refresh).toHaveBeenCalled();
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "owner@example.test", password: "correct-horse-battery" });
    expect(auth.signInWithPassword.mock.calls[0][0]).not.toHaveProperty("userId");
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
  });

  test("password visibility control toggles the input type and aria state", () => {
    render(<SignInForm config={CONFIG} nextPath="/workspace" />);
    const input = screen.getByLabelText("Password") as HTMLInputElement;
    expect(input.type).toBe("password");
    const show = screen.getByRole("button", { name: "Show password" });
    expect(show.getAttribute("aria-pressed")).toBe("false");
    expect(show.getAttribute("aria-controls")).toBe("signin-password");
    fireEvent.click(show);
    expect(input.type).toBe("text");
    expect(show.getAttribute("aria-pressed")).toBe("true");
    expect(show.textContent).toBe("Hide");
    fireEvent.click(show);
    expect(input.type).toBe("password");
  });
});

describe("SignUpForm", () => {
  test("validates email, password length and confirmation", () => {
    const auth = setupAuth();
    render(<SignUpForm config={CONFIG} />);
    const submit = screen.getByRole("button", { name: "Create account" });
    fireEvent.click(submit);
    expect(screen.getByRole("alert").textContent).toBe("Enter a valid email address.");
    fill("Email", "new-owner@example.test");
    fill("Password", "short");
    fill("Confirm password", "short");
    fireEvent.click(submit);
    expect(screen.getByRole("alert").textContent).toBe("Use a password with at least 8 characters.");
    fill("Password", "long-enough-password");
    fill("Confirm password", "different-password");
    fireEvent.click(submit);
    expect(screen.getByRole("alert").textContent).toBe("Passwords do not match.");
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  test("shows loading while creating an account", async () => {
    setupAuth({ signUp: vi.fn(() => new Promise(() => {})) });
    render(<SignUpForm config={CONFIG} />);
    fill("Email", "new-owner@example.test");
    fill("Password", "long-enough-password");
    fill("Confirm password", "long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    const button = await screen.findByRole("button", { name: "Creating account…" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Email") as HTMLInputElement).disabled).toBe(true);
  });

  test("registers an email and shows the confirmation state without exposing tokens", async () => {
    const auth = setupAuth({
      signUp: vi.fn().mockResolvedValue({ data: { session: null, user: { id: "private-id" } }, error: null }),
    });
    render(<SignUpForm config={CONFIG} />);
    fill("Email", " new-owner@example.test ");
    fill("Password", "long-enough-password");
    fill("Confirm password", "long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByRole("heading", { name: "Check your email" });
    const state = document.querySelector('[data-state="check-email"]');
    expect(state?.getAttribute("role")).toBe("status");
    expect(document.body.textContent).toContain("new-owner@example.test");
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "new-owner@example.test",
      password: "long-enough-password",
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fworkspace` },
    });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("access_token");
    expect(document.body.textContent).not.toContain("refresh_token");
  });

  test("never keeps a session returned before email confirmation", async () => {
    const auth = setupAuth({
      signUp: vi.fn().mockResolvedValue({ data: { session: { access_token: "session-secret-token" } }, error: null }),
    });
    render(<SignUpForm config={CONFIG} />);
    fill("Email", "new-owner@example.test");
    fill("Password", "long-enough-password");
    fill("Confirm password", "long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByRole("heading", { name: "Check your email" });
    expect(auth.signOut).toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("session-secret-token");
  });

  test("maps provider errors safely and offers a bounded resend", async () => {
    setupAuth({
      signUp: vi.fn().mockResolvedValue({ data: {}, error: { code: "over_request_rate_limit", status: 429, message: "provider-text" } }),
    });
    render(<SignUpForm config={CONFIG} />);
    fill("Email", "new-owner@example.test");
    fill("Password", "long-enough-password");
    fill("Confirm password", "long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Too many attempts. Wait a minute and try again."));
    expect(document.body.textContent).not.toContain("provider-text");

    const second = setupAuth({ signUp: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) });
    cleanup();
    render(<SignUpForm config={CONFIG} />);
    fill("Email", "new-owner@example.test");
    fill("Password", "long-enough-password");
    fill("Confirm password", "long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    const resend = await screen.findByRole("button", { name: "Resend confirmation email" });
    fireEvent.click(resend);
    await waitFor(() =>
      expect((screen.getByRole("button", { name: /Resend available in (60|59)s/ }) as HTMLButtonElement).disabled).toBe(true),
    );
    expect(second.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "new-owner@example.test",
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fworkspace` },
    });
    expect(document.querySelector('[data-state="check-email"]')?.textContent).toContain("If this address still needs confirmation");
    expect(screen.getByRole("button", { name: "Use a different email" })).toBeTruthy();
  });

  test("provides independent password visibility controls", () => {
    render(<SignUpForm config={CONFIG} />);
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    const confirm = screen.getByLabelText("Confirm password") as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password.type).toBe("text");
    expect(confirm.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Show confirm password" }));
    expect(confirm.type).toBe("text");
  });
});

describe("ForgotPasswordForm", () => {
  test("validates email and shows loading state", async () => {
    setupAuth({ resetPasswordForEmail: vi.fn(() => new Promise(() => {})) });
    render(<ForgotPasswordForm config={CONFIG} />);
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(screen.getByRole("alert").textContent).toBe("Enter a valid email address.");
    fill("Email", "owner@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    const button = await screen.findByRole("button", { name: "Sending…" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  test("uses a neutral response for unknown accounts and never reflects provider text", async () => {
    const auth = setupAuth({
      resetPasswordForEmail: vi.fn().mockResolvedValue({
        error: { code: "user_not_found", status: 400, message: "provider-private-detail" },
      }),
    });
    render(<ForgotPasswordForm config={CONFIG} />);
    fill("Email", "owner@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    await screen.findByRole("heading", { name: "Check your email" });
    expect(document.querySelector('[data-state="reset-sent"]')?.textContent).toContain("If an account exists for that email address");
    expect(document.body.textContent).not.toContain("provider-private-detail");
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("owner@example.test", {
      redirectTo: `${window.location.origin}/auth/callback?next=%2Freset-password`,
    });
  });

  test("shows rate-limit and unavailable errors", async () => {
    setupAuth({
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: { code: "over_request_rate_limit", status: 429 } }),
    });
    render(<ForgotPasswordForm config={CONFIG} />);
    fill("Email", "owner@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Too many attempts. Wait a minute and try again."));

    setupAuth({ resetPasswordForEmail: vi.fn().mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 0 } }) });
    cleanup();
    render(<ForgotPasswordForm config={CONFIG} />);
    fill("Email", "owner@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Authentication is unavailable right now. Try again later."));
  });
});

describe("ResetPasswordForm", () => {
  test("validates new password and confirmation", () => {
    const auth = setupAuth();
    render(<ResetPasswordForm config={CONFIG} />);
    const submit = screen.getByRole("button", { name: "Update password" });
    fireEvent.click(submit);
    expect(screen.getByRole("alert").textContent).toBe("Use a password with at least 8 characters.");
    fill("New password", "long-enough-password");
    fill("Confirm new password", "different-password");
    fireEvent.click(submit);
    expect(screen.getByRole("alert").textContent).toBe("Passwords do not match.");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  test("updates the password, ends the recovery session and shows success", async () => {
    const auth = setupAuth({ updateUser: vi.fn().mockResolvedValue({ error: null }) });
    render(<ResetPasswordForm config={CONFIG} />);
    fill("New password", "new-long-password");
    fill("Confirm new password", "new-long-password");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    await screen.findByRole("heading", { name: "Password updated" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "new-long-password" });
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" }));
    expect(fetch).toHaveBeenCalledWith("/auth/signout", { method: "POST", credentials: "same-origin" });
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in");
    expect(document.body.textContent).not.toContain("new-long-password");
  });

  test("still shows success when clearing the recovery marker fails, with the session already ended", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network-private-detail")));
    const auth = setupAuth({ updateUser: vi.fn().mockResolvedValue({ error: null }) });
    render(<ResetPasswordForm config={CONFIG} />);
    fill("New password", "new-long-password");
    fill("Confirm new password", "new-long-password");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    await screen.findByRole("heading", { name: "Password updated" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(document.body.textContent).not.toContain("network-private-detail");
  });

  test("shows loading and maps same-password errors safely", async () => {
    setupAuth({ updateUser: vi.fn(() => new Promise(() => {})) });
    render(<ResetPasswordForm config={CONFIG} />);
    fill("New password", "long-enough-password");
    fill("Confirm new password", "long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    const button = await screen.findByRole("button", { name: "Updating password…" });
    expect((button as HTMLButtonElement).disabled).toBe(true);

    setupAuth({
      updateUser: vi.fn().mockResolvedValue({ error: { code: "same_password", status: 422, message: "provider-private" } }),
    });
    cleanup();
    render(<ResetPasswordForm config={CONFIG} />);
    fill("New password", "long-enough-password");
    fill("Confirm new password", "long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Choose a password different from your current one."),
    );
    expect(document.body.textContent).not.toContain("provider-private");
  });
});

describe("ProviderUnavailable", () => {
  test("shows an honest unavailable state with no actionable auth form", () => {
    render(<ProviderUnavailable />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("data-state")).toBe("unavailable");
    expect(status.textContent).toContain("Authentication is not available");
    expect(document.querySelectorAll("form,input,button")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "Return to home" }).getAttribute("href")).toBe("/");
  });

  test("all form controls are labelled native controls with keyboard access", () => {
    render(<SignInForm config={CONFIG} nextPath="/workspace" />);
    for (const label of ["Email", "Password"]) {
      const control = screen.getByLabelText(label);
      expect(control.tagName).toMatch(/INPUT/);
      expect(control.getAttribute("tabindex")).toBeNull();
    }
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle.getAttribute("type")).toBe("button");
    expect(toggle.getAttribute("tabindex")).toBeNull();
    expect(toggle.getAttribute("aria-controls")).toBe("signin-password");
  });
});
