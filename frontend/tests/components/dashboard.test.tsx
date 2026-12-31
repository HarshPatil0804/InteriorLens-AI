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
const uploadedRoom = {
  id: ROOM_ID,
  projectId: PROJECT_ID,
  name: "Reading corner",
  originalImage: {
    fileId: "c".repeat(32),
    mimeType: "image/jpeg",
    sizeBytes: 3,
    sha256: "a".repeat(64),
    uploadedAt: "2026-12-29T09:00:00.000Z",
  },
  originalImageHash: "a".repeat(64),
  sourceWidth: 600,
  sourceHeight: 400,
  orientedSha256: "b".repeat(64),
  width: 400,
  height: 600,
  createdAt: "2026-12-29T09:00:00.000Z",
  updatedAt: "2026-12-29T09:00:00.000Z",
  status: "ready",
};

function requestBody(init?: RequestInit): unknown {
  if (!init?.body) return null;
  if (typeof FormData !== "undefined" && init.body instanceof FormData) {
    const formData: Record<string, unknown> = {};
    for (const [key, value] of init.body.entries()) {
      formData[key] = typeof value === "string"
        ? value
        : { name: value.name, type: value.type, size: value.size };
    }
    return { formData };
  }
  return JSON.parse(String(init.body));
}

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
      body: requestBody(init),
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
    expect(screen.getByRole("heading", { level: 4, name: "Add a room photograph" })).toBeTruthy();
    expect(screen.getByLabelText("Photograph")).toBeTruthy();
    expect(screen.getByLabelText("Room name")).toBeTruthy();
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
    expect((await screen.findAllByText("Main living room")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("processing").length).toBeGreaterThan(0);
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

  test("uploads a room photograph through the BFF, shows progress and appends the ready room", async () => {
    let uploaded = false;
    let resolveUpload: ((response: Response) => void) | null = null;
    const { calls } = mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        return json({
          projects: [{ ...project, metadata: { ...project.metadata, roomCount: uploaded ? 2 : 1 } }],
          total: 1,
          page: 1,
          pageSize: 12,
        });
      }
      if (call.method === "GET" && call.url === `/api/projects/${PROJECT_ID}`) return json(emptyDetail);
      if (call.method === "POST" && call.url === `/api/projects/${PROJECT_ID}/rooms`) {
        uploaded = true;
        return new Promise<Response>((resolve) => { resolveUpload = resolve; });
      }
      return json({}, 404);
    });
    render(<ProjectDashboard user={USER} />);
    await screen.findByRole("heading", { level: 3, name: "Living room refresh" });
    fireEvent.click(screen.getByRole("button", { name: "Open project Living room refresh" }));
    await screen.findByRole("heading", { level: 2, name: "Living room refresh" });

    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    expect(screen.getByRole("alert").textContent).toContain("Enter a room name.");
    fireEvent.change(screen.getByLabelText("Room name"), { target: { value: "Reading corner" } });
    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    expect(screen.getByRole("alert").textContent).toContain("Choose a photograph to upload.");

    const file = new File([new Uint8Array([1, 2, 3])], "room.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Photograph"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    expect(await screen.findByRole("button", { name: "Uploading photograph…" })).toBeTruthy();
    expect((screen.getByLabelText("Photograph") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("Room name") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("Uploading and processing photograph.")).toBeTruthy();

    await act(async () => {
      resolveUpload!(json({ room: uploadedRoom }, 201));
    });
    expect(await screen.findByText("Room added from photograph.")).toBeTruthy();
    expect(screen.getAllByText("Reading corner").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ready").length).toBeGreaterThan(0);
    const previews = screen.getAllByAltText("Reading corner room photograph");
    expect(previews).toHaveLength(2);
    for (const preview of previews) {
      expect(preview.getAttribute("src")).toBe(`/api/projects/${PROJECT_ID}/rooms/${ROOM_ID}/preview`);
      expect(preview.getAttribute("src")).not.toContain("_next/image");
    }
    expect(document.querySelector(".room-detail img")?.getAttribute("src")).toBe(
      `/api/projects/${PROJECT_ID}/rooms/${ROOM_ID}/preview`,
    );
    await waitFor(() => expect(screen.getByText("2 rooms")).toBeTruthy());
    expect((screen.getByLabelText("Room name") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Photograph") as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();

    const post = calls.find((call) => call.method === "POST" && call.url === `/api/projects/${PROJECT_ID}/rooms`);
    expect(post?.headers).toEqual({ Accept: "application/json" });
    expect(post?.body).toEqual({
      formData: { name: "Reading corner", file: { name: "room.jpg", type: "image/jpeg", size: 3 } },
    });
    expect(JSON.stringify(calls)).not.toContain("header.payload.signature");
  });

  test("validates photograph type, empty file and size before upload", async () => {
    const { calls } = mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        return json({ projects: [project], total: 1, page: 1, pageSize: 12 });
      }
      if (call.method === "GET" && call.url === `/api/projects/${PROJECT_ID}`) return json(emptyDetail);
      return json({}, 404);
    });
    render(<ProjectDashboard user={USER} />);
    await screen.findByRole("heading", { level: 3, name: "Living room refresh" });
    fireEvent.click(screen.getByRole("button", { name: "Open project Living room refresh" }));
    await screen.findByRole("heading", { level: 2, name: "Living room refresh" });
    fireEvent.change(screen.getByLabelText("Room name"), { target: { value: "Reading corner" } });

    const fileInput = screen.getByLabelText("Photograph");
    fireEvent.change(fileInput, { target: { files: [new File(["heic"], "room.heic", { type: "image/heic" })] } });
    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    expect(screen.getByRole("alert").textContent).toContain("Choose a JPEG, PNG or WebP image");

    fireEvent.change(fileInput, { target: { files: [new File([], "empty.jpg", { type: "image/jpeg" })] } });
    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    expect(screen.getByRole("alert").textContent).toContain("The selected file is empty.");

    fireEvent.change(fileInput, {
      target: { files: [{ name: "huge.jpg", type: "image/jpeg", size: 50_000_001 }] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    expect(screen.getByRole("alert").textContent).toContain("Choose a photograph that is 50 MB or smaller.");
    expect(calls.some((call) => call.method === "POST")).toBe(false);
    expect(screen.getByText("No rooms yet.")).toBeTruthy();
  });

  test("shows server, busy and session-expired upload errors without adding a room", async () => {
    let responseMode: "busy" | "large" | "expired" = "busy";
    mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        return json({ projects: [project], total: 1, page: 1, pageSize: 12 });
      }
      if (call.method === "GET" && call.url === `/api/projects/${PROJECT_ID}`) return json(emptyDetail);
      if (call.method === "POST" && call.url === `/api/projects/${PROJECT_ID}/rooms`) {
        if (responseMode === "busy") {
          return json({
            error: {
              code: "SERVICE_UNAVAILABLE",
              message: "A photograph is already being processed. Try again shortly.",
              correlationId: "c",
              recoverable: true,
            },
          }, 503);
        }
        if (responseMode === "large") {
          return json({
            error: {
              code: "FILE_TOO_LARGE",
              message: "The photograph is larger than the 50 MB limit.",
              correlationId: "c",
              recoverable: true,
            },
          }, 413);
        }
        return json({
          error: { code: "UNAUTHENTICATED", message: "Sign in required.", correlationId: "c", recoverable: true },
        }, 401);
      }
      return json({}, 404);
    });
    render(<ProjectDashboard user={USER} />);
    await screen.findByRole("heading", { level: 3, name: "Living room refresh" });
    fireEvent.click(screen.getByRole("button", { name: "Open project Living room refresh" }));
    await screen.findByRole("heading", { level: 2, name: "Living room refresh" });
    fireEvent.change(screen.getByLabelText("Room name"), { target: { value: "Reading corner" } });
    const file = new File([new Uint8Array([1, 2, 3])], "room.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Photograph"), { target: { files: [file] } });

    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    expect((await screen.findByRole("alert")).textContent).toContain("A photograph is already being processed. Try again shortly.");
    expect((screen.getByLabelText("Photograph") as HTMLInputElement).disabled).toBe(false);

    responseMode = "large";
    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("The photograph is larger than the 50 MB limit."));

    responseMode = "expired";
    fireEvent.click(screen.getByRole("button", { name: "Add room" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Your session has expired. Sign in again to upload a photograph."));
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe(
      "/sign-in?next=%2Fworkspace&reason=session-expired",
    );
    expect(screen.getByText("No rooms yet.")).toBeTruthy();
    expect(screen.queryByText("Room added from photograph.")).toBeNull();
  });

  test("shows room card and larger detail previews with loading, loaded and error states", async () => {
    mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        return json({ projects: [{ ...project, metadata: { ...project.metadata, roomCount: 1 } }], total: 1, page: 1, pageSize: 12 });
      }
      if (call.method === "GET" && call.url === `/api/projects/${PROJECT_ID}`) {
        return json({ project: { ...project, metadata: { ...project.metadata, roomCount: 1 } }, rooms: [{ id: ROOM_ID, name: "Reading corner", status: "ready" }], variants: [] });
      }
      return json({}, 404);
    });
    render(<ProjectDashboard user={USER} />);
    await screen.findByRole("heading", { level: 3, name: "Living room refresh" });
    fireEvent.click(screen.getByRole("button", { name: "Open project Living room refresh" }));
    const previews = await screen.findAllByAltText("Reading corner room photograph");
    expect(previews).toHaveLength(2);
    expect(screen.getAllByText("Loading photograph…")).toHaveLength(2);
    for (const preview of previews) {
      expect(preview.getAttribute("src")).toBe(`/api/projects/${PROJECT_ID}/rooms/${ROOM_ID}/preview`);
      expect(preview.getAttribute("loading")).toMatch(/^(lazy|eager)$/);
      expect(preview.getAttribute("decoding")).toBe("async");
    }
    fireEvent.load(previews[0]);
    await waitFor(() => expect(screen.getAllByText("Loading photograph…")).toHaveLength(1));
    expect(previews[0].parentElement?.getAttribute("data-state")).toBe("loaded");
    fireEvent.error(previews[1]);
    expect(await screen.findAllByText("Photograph unavailable")).toHaveLength(1);
    expect(screen.getByText("The room photograph could not be loaded.")).toBeTruthy();
    expect(screen.getAllByAltText("Reading corner room photograph")).toHaveLength(1);
    expect(document.getElementById("room-detail-title")?.textContent).toBe("Reading corner");
  });

  test("shows a pending preview state for non-ready rooms and selects another room card", async () => {
    const SECOND_ROOM = "99999999-2222-4333-8444-555555555555";
    mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        return json({ projects: [{ ...project, metadata: { ...project.metadata, roomCount: 3 } }], total: 1, page: 1, pageSize: 12 });
      }
      if (call.method === "GET" && call.url === `/api/projects/${PROJECT_ID}`) {
        return json({
          project: { ...project, metadata: { ...project.metadata, roomCount: 3 } },
          rooms: [
            { id: ROOM_ID, name: "Reading corner", status: "ready" },
            { id: SECOND_ROOM, name: "Kitchen light", status: "ready" },
            { id: "88888888-2222-4333-8444-555555555555", name: "Pending study", status: "processing" },
          ],
          variants: [],
        });
      }
      return json({}, 404);
    });
    render(<ProjectDashboard user={USER} />);
    await screen.findByRole("heading", { level: 3, name: "Living room refresh" });
    fireEvent.click(screen.getByRole("button", { name: "Open project Living room refresh" }));
    await waitFor(() => expect(document.getElementById("room-detail-title")?.textContent).toBe("Reading corner"));
    expect(screen.getAllByText("Preview pending")).toHaveLength(1);
    expect(screen.queryByAltText("Pending study room photograph")).toBeNull();
    expect(document.querySelector(".room-detail img")?.getAttribute("src")).toBe(
      `/api/projects/${PROJECT_ID}/rooms/${ROOM_ID}/preview`,
    );
    fireEvent.click(screen.getByRole("button", { name: "View room Pending study" }));
    expect(document.getElementById("room-detail-title")?.textContent).toBe("Pending study");
    expect(screen.getAllByText("Preview pending")).toHaveLength(2);
    expect(screen.queryByAltText("Pending study room photograph")).toBeNull();
    expect(screen.getByText("A larger preview appears when this room is ready.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View room Kitchen light" }));
    expect(document.getElementById("room-detail-title")?.textContent).toBe("Kitchen light");
    expect(document.querySelector(".room-detail img")?.getAttribute("src")).toBe(
      `/api/projects/${PROJECT_ID}/rooms/${SECOND_ROOM}/preview`,
    );
    expect(screen.getByRole("button", { name: "View room Kitchen light" }).getAttribute("aria-pressed")).toBe("true");
  });

  test("clears previous project and preview state when the signed-in account changes", async () => {
    let mode: "owner-a" | "owner-b" = "owner-a";
    let listCalls = 0;
    const { calls } = mockFetch((call) => {
      if (call.method === "GET" && call.url.startsWith("/api/projects?")) {
        listCalls += 1;
        return json({
          projects: mode === "owner-a" ? [project] : [],
          total: mode === "owner-a" ? 1 : 0,
          page: 1,
          pageSize: 12,
        });
      }
      if (call.method === "GET" && call.url === `/api/projects/${PROJECT_ID}`) {
        return json({
          project,
          rooms: [{ id: ROOM_ID, name: "Reading corner", status: "ready" }],
          variants: [],
        });
      }
      return json({}, 404);
    });
    const { rerender } = render(<ProjectDashboard user={USER} />);
    await screen.findByRole("heading", { level: 3, name: "Living room refresh" });
    fireEvent.click(screen.getByRole("button", { name: "Open project Living room refresh" }));
    expect(await screen.findAllByAltText("Reading corner room photograph")).toHaveLength(2);
    expect(listCalls).toBe(1);
    mode = "owner-b";
    rerender(<ProjectDashboard user={{ id: "aaaaaaaa-8b1d-4c7a-9e2f-1a2b3c4d5e6f", email: "other@example.test" }} />);
    expect(await screen.findByText("No projects yet")).toBeTruthy();
    await waitFor(() => expect(listCalls).toBe(2));
    expect(screen.queryByAltText("Reading corner room photograph")).toBeNull();
    expect(screen.queryByText("Reading corner")).toBeNull();
    expect(document.querySelector(".project-detail")).toBeNull();
    expect(calls.some((call) => call.url === `/api/projects/${PROJECT_ID}`)).toBe(true);
    expect(JSON.stringify(calls)).not.toContain("header.payload.signature");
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
