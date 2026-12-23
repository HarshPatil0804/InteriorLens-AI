import { test, expect } from "@playwright/test";

const sizes = [
  ["mobile", 390, 844],
  ["tablet", 768, 1024],
  ["laptop", 1366, 768],
  ["desktop", 1920, 1080],
] as const;

for (const [name, width, height] of sizes) {
  test(name, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", msg => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("requestfailed", request => errors.push(request.url()));
    page.on("response", response => {
      if (response.status() >= 400) errors.push(response.url());
    });
    await page.route("**/*", route => {
      const url = route.request().url();
      if (new URL(url).origin === baseURL) return route.continue();
      errors.push(url);
      return route.abort();
    });
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("InteriorLens AI | Room visualization");
    const main = page.getByRole("main");
    await expect(main).toContainText("not yet available");
    await expect(page.getByRole("banner")).toContainText("InteriorLens AI");
    await expect(page.getByRole("heading")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("main button, main input, main canvas, main form")).toHaveCount(0);
    const status = page.getByRole("status");
    await expect(status).toHaveAttribute("aria-live", "polite");
    await expect(status).toHaveAttribute("data-state", /^(connected|unavailable)$/);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const layout = await page.evaluate(() => {
      function luminance(rgb: string) {
        const [r, g, b] = rgb.match(/\d+/g)!.map(component => {
          const v = Number(component) / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const text = [...document.querySelectorAll("header span, header .connection, h1, main p")];
      const readings = text.map(el => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const surface = el.closest("header") ?? document.body;
        const background = luminance(getComputedStyle(surface).backgroundColor);
        return {
          contrast: (background + 0.05) / (luminance(style.color) + 0.05),
          font: parseFloat(style.fontSize),
          visible: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 &&
            rect.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1,
        };
      });
      return {
        readings, overflow: document.documentElement.scrollWidth > innerWidth,
        columns: getComputedStyle(document.querySelector("main")!).gridTemplateColumns.split(" ").length,
      };
    });
    expect(layout.overflow).toBe(false);
    expect(layout.columns).toBe(width >= 1024 ? 2 : 1);
    expect(layout.readings).toHaveLength(5);
    for (const item of layout.readings) {
      expect(item.visible).toBe(true);
      expect(item.font).toBeGreaterThanOrEqual(14);
      expect(item.contrast).toBeGreaterThanOrEqual(4.5);
    }
    await page.screenshot({ path: info.outputPath(name + ".png") });
    await page.keyboard.press("Tab");
    const link = page.getByRole("link", { name: "Skip to content" });
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
    await expect(link).toHaveCSS("outline-style", "solid");
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Enter");
    await expect(main).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(main).not.toBeFocused();
    console.log(name, response?.status(), await page.title(), "errors:", errors);
    expect(errors).toEqual([]);
  });
}
