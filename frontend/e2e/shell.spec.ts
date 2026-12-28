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
    await expect(page.getByRole("banner")).toContainText("InteriorLens AI");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rooms, considered in every light.");
    await expect(page.getByRole("link", { name: "Open your workspace" })).toHaveAttribute("href", "/sign-in");
    await expect(page.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/sign-up");
    await expect(page.getByRole("link", { name: "Open the project studio" })).toHaveAttribute("href", "/workspace");
    for (const marker of ["Available now", "Next phase", "Planned", "decoding limits"]) {
      await expect(main).toContainText(marker);
    }
    await expect(main.locator("button, input, select, textarea, form, canvas")).toHaveCount(0);
    const status = page.getByRole("status");
    await expect(status).toHaveAttribute("aria-live", "polite");
    await expect(status).toHaveAttribute("data-state", /^(connected|unavailable)$/);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForFunction(() =>
      [...document.querySelectorAll("main img")].every((node) => {
        const img = node as HTMLImageElement;
        return img.complete && img.naturalWidth > 0;
      }),
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    const images = await page.evaluate(() =>
      [...document.querySelectorAll("main img")].map((node) => {
        const img = node as HTMLImageElement;
        return {
          loaded: img.complete && img.naturalWidth > 0,
          alt: img.getAttribute("alt"),
        };
      }),
    );
    expect(images.length).toBe(3);
    for (const image of images) expect(image.loaded).toBe(true);
    expect(images.filter((image) => image.alt && image.alt.length > 10).length).toBeGreaterThanOrEqual(1);
    const layout = await page.evaluate(() => {
      function luminance(rgb: string) {
        const [r, g, b] = rgb.match(/\d+/g)!.map(component => {
          const v = Number(component) / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const text = [...document.querySelectorAll("header .name, header .stage, header .connection, header .header-link, h1, .hero-lede, .workflow-card p, .site-footer span")];
      const readings = text.map(el => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const surface = el.closest("header, footer") ?? document.body;
        const background = luminance(getComputedStyle(surface).backgroundColor);
        return {
          sample: (el.textContent ?? "").trim().slice(0, 24),
          contrast: (Math.max(background, luminance(style.color)) + 0.05) / (Math.min(background, luminance(style.color)) + 0.05),
          font: parseFloat(style.fontSize),
          visible: rect.left >= -1 && rect.right <= innerWidth + 1 && rect.width > 0 && rect.height > 0,
        };
      });
      return {
        readings,
        overflow: document.documentElement.scrollWidth > innerWidth,
        heroColumns: getComputedStyle(document.querySelector(".hero")!).gridTemplateColumns.split(" ").length,
      };
    });
    expect(layout.overflow).toBe(false);
    expect(layout.heroColumns).toBe(width >= 1024 ? 2 : 1);
    for (const item of layout.readings) {
      expect(item.visible, `visible: ${item.sample}`).toBe(true);
      expect(item.font, `font: ${item.sample}`).toBeGreaterThanOrEqual(12);
      expect(item.contrast, `contrast: ${item.sample}`).toBeGreaterThanOrEqual(4.5);
    }
    await page.screenshot({ path: info.outputPath(name + ".png"), fullPage: true });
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
    expect(errors).toEqual([]);
  });
}
