import { test, expect, type Page } from "@playwright/test";

const sizes = [
  ["mobile", 390, 844],
  ["tablet", 768, 1024],
  ["desktop", 1440, 1000],
] as const;

async function installLayoutShiftObserver(page: Page) {
  await page.addInitScript(() => {
    const state = { cls: 0 };
    (window as unknown as { __motionCls?: typeof state }).__motionCls = state;
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
          if (!shift.hadRecentInput && typeof shift.value === "number") state.cls += shift.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {
      // Layout-shift entries are Chromium-only; layout and overflow checks still run.
    }
  });
}

async function waitForHero(page: Page) {
  await page.waitForFunction(() => {
    const targets = [
      document.querySelector("#hero-title"),
      document.querySelector(".hero-visual"),
      document.querySelector(".hero-reveal-media"),
    ];
    return targets.every((element) => element && parseFloat(getComputedStyle(element).opacity) >= 0.99);
  }, { timeout: 8000 });
  await page.waitForFunction(() => {
    const hero = document.querySelector(".hero-visual img") as HTMLImageElement | null;
    return Boolean(hero && hero.complete && hero.naturalWidth > 0);
  });
}

async function settleInView(page: Page, selector: string) {
  // Park the pointer so a card that scrolls under the old cursor position
  // does not stay in its hover state while the entrance animation settles.
  await page.mouse.move(2, 2);
  await page.locator(selector).first().evaluate((element) => {
    element.scrollIntoView({ block: "center", behavior: "instant" });
  });
  await page.waitForFunction((target) => {
    const element = document.querySelector(target);
    if (!element) return false;
    const style = getComputedStyle(element);
    return parseFloat(style.opacity) >= 0.99 && (style.transform === "none" || style.transform === "matrix(1, 0, 0, 1, 0, 0)");
  }, selector);
}

for (const [name, width, height] of sizes) {
  test(`motion entrance and reveals stay stable at ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await installLayoutShiftObserver(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.goto("/", { waitUntil: "networkidle" });
    await waitForHero(page);
    expect(await page.locator("#hero-title").evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
    expect(await page.locator(".hero-visual img").evaluate((element) => {
      const img = element as HTMLImageElement;
      return img.complete && img.naturalWidth > 0;
    })).toBe(true);
    const heroLayout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      columns: getComputedStyle(document.querySelector(".hero")!).gridTemplateColumns.split(" ").length,
    }));
    expect(heroLayout.overflow).toBe(false);
    expect(heroLayout.columns).toBe(width >= 1024 ? 2 : 1);

    await settleInView(page, ".workflow-card");
    await settleInView(page, ".mood-grid figure");
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll("main img")];
      return images.length === 3 && images.every((node) => {
        const img = node as HTMLImageElement;
        return img.complete && img.naturalWidth > 0;
      });
    });
    await page.waitForTimeout(400);

    const parity = await page.evaluate(() => {
      const hero = document.querySelector(".hero-parallax");
      const cards = [...document.querySelectorAll(".workflow-card")];
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        parallax: hero ? getComputedStyle(hero).transform : "none",
        cardTransforms: cards.map((card) => getComputedStyle(card).transform),
        cls: (window as unknown as { __motionCls?: { cls: number } }).__motionCls?.cls ?? 0,
      };
    });
    expect(parity.overflow).toBe(false);
    expect(parity.parallax).not.toBe("none");
    expect(parity.cardTransforms.every((value) => value === "none" || value === "matrix(1, 0, 0, 1, 0, 0)")).toBe(true);
    expect(parity.cls).toBeLessThan(0.01);
    expect(errors).toEqual([]);
  });
}

test("reduced motion shows content without transforms and keeps keyboard access", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  const initial = await page.evaluate(() => {
    const selectors = [
      ".hero-copy",
      ".hero-copy > *",
      ".hero-visual",
      ".hero-parallax",
      ".hero-reveal-media",
      ".workflow",
      ".workflow-card",
      ".mood",
      ".mood-copy",
      ".mood-grid figure",
    ];
    return selectors.flatMap((selector) =>
      [...document.querySelectorAll(selector)].map((element) => ({
        selector,
        opacity: getComputedStyle(element).opacity,
        transform: getComputedStyle(element).transform,
      })),
    );
  });
  for (const item of initial) {
    expect(item.opacity, item.selector).toBe("1");
    expect(item.transform, item.selector).toBe("none");
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Open your workspace" })).toBeFocused();
});

test("hover interactions lift cards and zoom photographs without layout shift", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await installLayoutShiftObserver(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await waitForHero(page);
  const button = page.getByRole("link", { name: "Open your workspace" });
  await button.hover();
  await expect.poll(() => button.evaluate((element) => getComputedStyle(element).transform), { timeout: 2000 }).not.toBe("none");

  const card = page.locator(".workflow-card").first();
  await settleInView(page, ".workflow-card");
  await card.hover();
  await expect.poll(
    () => card.evaluate((element) => {
      const transform = getComputedStyle(element).transform;
      if (transform === "none") return 0;
      const values = transform.match(/matrix\(([^)]+)\)/);
      return values ? Number(values[1].split(",")[5]) : 0;
    }),
    { timeout: 2000 },
  ).toBeLessThan(-2);

  const figure = page.locator(".mood-grid figure").first();
  await settleInView(page, ".mood-grid figure");
  await figure.hover();
  await expect.poll(
    () => figure.locator("img").evaluate((element) => {
      const matrix = getComputedStyle(element).transform;
      if (matrix === "none") return 1;
      const values = matrix.match(/matrix\(([^)]+)\)/);
      return values ? Number(values[1].split(",")[0]) : 1;
    }),
    { timeout: 3000 },
  ).toBeGreaterThan(1.01);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __motionCls?: { cls: number } }).__motionCls?.cls ?? 0)).toBeLessThan(0.01);
});
