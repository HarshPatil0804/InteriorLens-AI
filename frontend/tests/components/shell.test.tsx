import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import Home from "@/app/page";
import { metadata } from "@/app/layout";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the landing shell identifies the product and only offers working routes", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  render(<Home />);
  expect(screen.getByRole("banner").textContent).toContain("InteriorLens AI");
  expect(metadata.title).toBe("InteriorLens AI | Room visualization");
  const main = screen.getByRole("main");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Rooms, considered in every light.");
  expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#" + main.id);
  expect(screen.getByRole("link", { name: "Open your workspace" }).getAttribute("href")).toBe("/sign-in");
  expect(screen.getByRole("link", { name: "Create an account" }).getAttribute("href")).toBe("/sign-up");
  expect(screen.getByRole("link", { name: "Open the project studio" }).getAttribute("href")).toBe("/workspace");
  expect(screen.getByRole("status").textContent).toBe("Checking connection…");
  expect(main.textContent).toMatch(/available now/i);
  expect(main.textContent).toMatch(/next phase/i);
  expect(main.textContent).toMatch(/decoding limits/i);
  expect(document.querySelectorAll("button,input,select,textarea,form,canvas")).toHaveLength(0);
});
