import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import Home from "@/app/page";
import { metadata } from "@/app/layout";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the shell identifies the product and exposes only the skip link", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  render(<Home />);
  expect(screen.getByRole("banner").textContent).toContain("InteriorLens AI");
  expect(metadata.title).toBe("InteriorLens AI | Room visualization");
  const main = screen.getByRole("main");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Room visualization");
  expect(screen.getAllByRole("heading")).toHaveLength(1);
  expect(main.textContent).toMatch(/not yet available/i);
  expect(screen.getByRole("link").getAttribute("href")).toBe("#" + main.id);
  expect(screen.getByRole("status").textContent).toBe("Checking connection…");
  expect(document.querySelectorAll("button,input,select,textarea,form,canvas")).toHaveLength(0);
});
