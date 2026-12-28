import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ProjectDashboard } from "@/components/projects/project-dashboard";

const USER = { id: "3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f", email: "owner@example.test" };
const PROJECT_ID = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const ROOM_ID = "11111111-2222-4333-8444-555555555555";
const project = {
  id: PROJECT_ID,
  name: "Living room refresh",
  description: "Warm neutrals and walnut.",
  createdAt: "2026-12-28T09:00:00.000Z",
  updatedAt: "2026-12-28T09:05:00.000Z",
  createdBy: USER.id,
  status: "active",
  metadata: { roomCount: 1, variantCount: 0, tags: [] },
};
const emptyDetail = { project, rooms: [], variants: [] };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
}

type Call = { url: string; method: string; body: unknown; headers: Record<string, string> };

function mockFetch(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : null,
      headers: { ...(init?.headers as Record<string, string> | undefined) },
    };
    calls.push(call);
    return handler(call);
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ProjectDashboard", () => {
  test("announces loading, then renders project cards from the validated list", async () => {
    let resolveList: ((response: Response) => void) | null = null;
    const { fn } = mockFetch(() => new Promise<Response>((resolve) => { resolveList = resolve; }));
    render(<ProjectDashboard user={USER} />);
    expect(screen.getByText("Loading projects…").textContent).toBe("Loading projects…");
    await act(async () => {
      resolveList!(json({ projects: [project], total: 1, page: 1, pageSize: 12 }));
    });
    expect(await screen.findByRole("heading", { level: 3, name: "Living room refresh" })).toBeTruthy();
    expect(screen.getByText("1 project")).toBeTruthy();
    expect(screen.getByText("1 room")).toBeTruthy();
    expect(screen.getByText("Updated")).toBeTruthy();
    expect(screen.getByText("Warm neutrals and walnut.")).toBeTruthy();
    expect(fn).toHaveBeenCalledTimes(1);
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/projects?page=1&pageSize=12&sortBy=updatedAt&sortOrder=desc");
    expect(init.credentials).toBe("same-origin");
    expect(init.cache).toBe("no-store");
    expect(JSON.stringify(init.headers)).not.toContain("Authorization");
    expect(document.body.textContent).not.toContain("header.payload.signature");
  });

  test("shows the empty state and creates a project through the BFF", async () => {
    let created = false;
    const { calls } = mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        return json({ projects: created ? [project] : [], total: created ? 1 : 0, page: 1, pageSize: 12 });
      }
      if (call.method === "POST" && call.url === "/api/projects") {
        created = true;
        return json({ project }, 201);
      }
      if (call.method === "GET" && call.url === `/api/projects/${PROJECT_ID}`) {
        return json(emptyDetail);
      }
      return json({ error: { code: "NOT_FOUND", message: "Resource not found.", correlationId: "c", recoverable: false } }, 404);
    });
    render(<ProjectDashboard user={USER} />);
    expect(await screen.findByText("No projects yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create your first project" }));
    expect(screen.getByRole("heading", { level: 2, name: /Start with the room/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(screen.getByRole("alert").textContent).toBe("Enter a project name.");
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Living room refresh" } });
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: "Warm neutrals and walnut." } });
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(await screen.findByText("Project created.")).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 2, name: "Living room refresh" })).toBeTruthy();
    expect(screen.getByText("No rooms yet.")).toBeTruthy();
    expect(screen.getByText(/Room photograph upload is not enabled yet/)).toBeTruthy();
    expect(screen.queryByLabelText(/upload/i)).toBeNull();
    expect(calls.some((call) => call.method === "POST" && call.url === "/api/projects" &&
      JSON.stringify(call.body) === JSON.stringify({ name: "Living room refresh", description: "Warm neutrals and walnut." }))).toBe(true);
  });

  test("opens detail, edits name and status, then confirms soft delete", async () => {
    let state = { ...project };
    let deleted = false;
    const { calls } = mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        return json({ projects: deleted ? [] : [state], total: deleted ? 0 : 1, page: 1, pageSize: 12 });
      }
      if (call.method === "GET" && call.url === `/api/projects/${PROJECT_ID}`) {
        return json({
          project: state,
          rooms: [{ id: ROOM_ID, name: "Main living room", status: "processing" }],
          variants: [],
        });
      }
      if (call.method === "PATCH" && call.url === `/api/projects/${PROJECT_ID}`) {
        state = { ...state, ...(call.body as { name?: string }), status: "archived", updatedAt: "2026-12-28T10:00:00.000Z" };
        return json({ project: state, rooms: [], variants: [] });
      }
      if (call.method === "DELETE" && call.url === `/api/projects/${PROJECT_ID}`) {
        deleted = true;
        return new Response(null, { status: 204 });
      }
      return json({ error: { code: "NOT_FOUND", message: "Resource not found.", correlationId: "c", recoverable: false } }, 404);
    });
    render(<ProjectDashboard user={USER} />);
    await screen.findByRole("heading", { level: 3, name: "Living room refresh" });
    fireEvent.click(screen.getByRole("button", { name: "Open project Living room refresh" }));
    expect(await screen.findByText("Main living room")).toBeTruthy();
    expect(screen.getByText("processing")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Renamed studio" } });
    fireEvent.change(screen.getByLabelText("Project status"), { target: { value: "archived" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Changes saved.")).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 2, name: "Renamed studio" })).toBeTruthy();
    const patchCall = calls.find((call) => call.method === "PATCH");
    expect(patchCall?.body).toEqual({ name: "Renamed studio", status: "archived" });

    fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
    expect(screen.getByRole("heading", { level: 4, name: "Delete this project?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep project" }));
    expect(screen.queryByRole("heading", { level: 4, name: "Delete this project?" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(await screen.findByText("Project deleted.")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("No projects yet")).toBeTruthy());
    expect(calls.some((call) => call.method === "DELETE" && call.url === `/api/projects/${PROJECT_ID}`)).toBe(true);
  });

  test("shows a safe error state and retries the list request", async () => {
    let fail = true;
    mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        if (fail) {
          fail = false;
          return json({ error: { code: "SERVICE_UNAVAILABLE", message: "Project service is temporarily unavailable.", correlationId: "c", recoverable: true } }, 503);
        }
        return json({ projects: [project], total: 1, page: 1, pageSize: 12 });
      }
      return json({}, 404);
    });
    render(<ProjectDashboard user={USER} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Projects could not be loaded");
    expect(alert.textContent).toContain("temporarily unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 3, name: "Living room refresh" })).toBeTruthy();
  });

  test("offers a safe sign-in link when the session has expired", async () => {
    mockFetch(() => json({ error: { code: "UNAUTHENTICATED", message: "Sign in required.", correlationId: "c", recoverable: true } }, 401));
    render(<ProjectDashboard user={USER} />);
    expect(await screen.findByText(/Your session has expired/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe("/sign-in?next=%2Fworkspace&reason=session-expired");
  });

  test("applies search, status and sort queries without exposing raw errors", async () => {
    const { calls } = mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        return json({ projects: [project], total: 1, page: 1, pageSize: 12 });
      }
      return json({}, 404);
    });
    render(<ProjectDashboard user={USER} />);
    await screen.findByRole("heading", { level: 3, name: "Living room refresh" });
    fireEvent.change(screen.getByLabelText("Search projects"), { target: { value: "oak" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(calls.some((call) => call.url.includes("search=oak"))).toBe(true));
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "archived" } });
    await waitFor(() => expect(calls.some((call) => call.url.includes("status=archived"))).toBe(true));
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "name-asc" } });
    await waitFor(() => expect(calls.some((call) => call.url.includes("sortBy=name") && call.url.includes("sortOrder=asc"))).toBe(true));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
