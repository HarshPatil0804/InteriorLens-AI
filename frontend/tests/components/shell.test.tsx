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
  // jsdom has no viewport observer APIs. The stub immediately marks targets in
  // view so scroll-triggered content renders during the component test.
  class MockIntersectionObserver implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "0px";
    readonly scrollMargin = "0px";
    readonly thresholds = [0];
    constructor(private readonly callback: IntersectionObserverCallback) {}
    disconnect() {}
    observe(target: Element) {
      this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this);
    }
    takeRecords() { return []; }
    unobserve() {}
  }
  class MockResizeObserver implements ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })));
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
  expect(main.querySelector(".hero-parallax")).not.toBeNull();
  expect(main.querySelectorAll(".hero-reveal-media")).toHaveLength(1);
  expect(main.querySelectorAll(".workflow-card")).toHaveLength(3);
  expect(main.querySelectorAll(".mood-grid figure")).toHaveLength(2);
  expect(document.querySelectorAll("button,input,select,textarea,form,canvas")).toHaveLength(0);
});
