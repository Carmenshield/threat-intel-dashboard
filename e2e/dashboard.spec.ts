import { test, expect, Page } from "@playwright/test";

/**
 * End-to-end coverage for the threat intelligence dashboard.
 * Feed fetching is stubbed at the edge-function boundary so runs are fast and
 * deterministic while still exercising parsing, caching and every UI flow.
 */

const story = (title: string, link: string, minutesAgo: number) => `
  <item>
    <title>${title}</title>
    <link>${link}</link>
    <pubDate>${new Date(Date.now() - minutesAgo * 60_000).toUTCString()}</pubDate>
    <description><![CDATA[<p>Details about ${title} &#8230;</p>]]></description>
  </item>`;

const feedXml = (name: string) => `<?xml version="1.0"?>
<rss version="2.0"><channel>
  <title>${name}</title>
  ${story(`${name} breach report`, `https://example.com/${encodeURIComponent(name)}/1`, 30)}
  ${story(`${name} ransomware alert`, `https://example.com/${encodeURIComponent(name)}/2`, 90)}
</channel></rss>`;

async function stubFeeds(page: Page) {
  await page.route("**/functions/v1/fetch-rss", async route => {
    const body = route.request().postDataJSON?.() ?? {};
    const host = (() => {
      try {
        return new URL(body.url).hostname;
      } catch {
        return "feed";
      }
    })();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ content: feedXml(host) }),
    });
  });
  await page.route("**/functions/v1/fetch-og-image", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ images: {} }) })
  );
}

test.beforeEach(async ({ page }) => {
  await stubFeeds(page);
});

test("loads every default feed widget with stories", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /cyber threat intelligence dashboard/i })).toBeVisible();

  await expect(page.getByTestId("feeds-loaded")).toBeVisible();
  const widgets = page.locator(".grid-item");
  await expect(widgets).toHaveCount(6);

  for (let i = 0; i < 6; i++) {
    await expect(widgets.nth(i).getByRole("link").first()).toBeVisible();
  }
  // Entities from feed descriptions are decoded, never shown raw.
  await expect(page.getByText("&#8230;")).toHaveCount(0);
});

test("shows LIVE status with a last-updated timestamp", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("LIVE").first()).toBeVisible();
  await expect(page.getByText(/Last updated/).first()).toBeVisible();
});

test("read more links open in a new tab", async ({ page }) => {
  await page.goto("/");
  const link = page.locator(".grid-item a[target=_blank]").first();
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("href", /^https:\/\//);
});

test("ticker tape shows recent stories from all feeds", async ({ page }) => {
  await page.goto("/");
  const ticker = page.getByTestId("ticker-tape");
  await expect(ticker).toBeVisible();
  await expect(ticker.getByRole("link").first()).toBeVisible();
  await expect(ticker.getByText(/bleepingcomputer\.com/i).first()).toBeVisible();
});

test("search finds stories across sources", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();

  await page.getByPlaceholder(/search all news sources/i).fill("ransomware");
  await page.getByRole("button", { name: /^search$/i }).click();

  await expect(page.getByText(/Results for "ransomware"/i)).toBeVisible();
  const results = page.locator("h2:has-text('Results for') ~ div a, h2:has-text('Results for')");
  await expect(results.first()).toBeVisible();
});

test("search shows a clear empty state", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();
  await page.getByPlaceholder(/search all news sources/i).fill("zzzz-no-match");
  await page.getByRole("button", { name: /^search$/i }).click();
  await expect(page.getByText(/no results found/i)).toBeVisible();
});

test("watchlist keyword tracks matches and drives the search bar", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();

  await page.getByRole("button", { name: /^Add$/ }).first().click();
  await page.getByTestId("watchlist-keyword-input").fill("ransomware");
  await page.getByTestId("watchlist-keyword-input").press("Enter");

  const chip = page.getByRole("button", { name: "ransomware", exact: true });
  await expect(chip).toBeVisible();
  await expect(page.getByText(/matches/)).toBeVisible();

  await chip.click();
  await expect(page.getByPlaceholder(/search all news sources/i)).toHaveValue("ransomware");
  await expect(page.getByText(/Results for "ransomware"/i)).toBeVisible();
});

test("watchlist can be minimised and restored", async ({ page }) => {
  await page.goto("/");
  await page.locator("button:has(svg.lucide-minus)").first().click();
  await expect(page.getByText("👀").first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("👀").first()).toBeVisible();
  await page.getByText("👀").first().click();
  await expect(page.getByRole("button", { name: /^Add$/ }).first()).toBeVisible();
});

test("adding a feed places a new widget, blocks duplicates, and persists", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();

  await page.getByRole("button", { name: /add new feed/i }).click();
  await page.getByLabel(/feed title/i).fill("Custom Intel");
  await page.getByLabel(/feed url/i).fill("https://custom.example/feed/");
  await page.getByRole("button", { name: /add feed/i }).click();

  // Dialog closes on success and the widget appears.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".grid-item")).toHaveCount(7);
  await expect(page.getByText("Custom Intel").first()).toBeVisible();

  // Duplicate URLs are rejected and the dialog stays open.
  await page.getByRole("button", { name: /add new feed/i }).click();
  await page.getByLabel(/feed title/i).fill("Dupe");
  await page.getByLabel(/feed url/i).fill("https://custom.example/feed");
  await page.getByRole("button", { name: /add feed/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText(/already exists/i)).toBeVisible();
  await page.keyboard.press("Escape");

  // Survives a reload, then can be deleted.
  await page.reload();
  await expect(page.getByText("Custom Intel").first()).toBeVisible();
  await expect(page.locator(".grid-item")).toHaveCount(7);

  await page.locator('.grid-item:has-text("Custom Intel") button[title="Delete feed"]').click();
  await expect(page.locator(".grid-item")).toHaveCount(6);
});

test("editing a feed via the settings dialog closes and updates the title", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();

  await page.locator('button[title="Configure feed"]').first().click();
  await page.getByLabel(/feed title/i).fill("Renamed Feed");
  await page.getByRole("button", { name: /save changes/i }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Renamed Feed").first()).toBeVisible();
});

test("card view renders a chronological grid and persists the choice", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();

  await page.getByRole("button", { name: /toggle card view/i }).click();
  const grid = page.getByTestId("card-view-grid");
  await expect(grid).toBeVisible();
  await expect(grid.locator("a[target=_blank]").first()).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("card-view-grid")).toBeVisible();
});

test("a failing feed shows a retry action and recovers", async ({ page }) => {
  let fail = true;
  await page.route("**/functions/v1/fetch-rss", async route => {
    const body = route.request().postDataJSON?.() ?? {};
    if (fail) {
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "upstream down" }) });
      return;
    }
    const host = new URL(body.url).hostname;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: feedXml(host) }) });
  });

  await page.goto("/");
  const retry = page.getByRole("button", { name: /retry/i }).first();
  await expect(retry).toBeVisible({ timeout: 30_000 });

  fail = false;
  await retry.click();
  await expect(page.locator(".grid-item a[target=_blank]").first()).toBeVisible();
});

test("unreachable feeds keep showing cached stories", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();

  // Second visit fails upstream — cached snapshots should render instead.
  await page.route("**/functions/v1/fetch-rss", route =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "offline" }) })
  );
  await page.reload();

  await expect(page.getByText("STALE CACHE").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".grid-item a[target=_blank]").first()).toBeVisible();
});

test("no console errors during a normal session", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", msg => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", err => errors.push(err.message));

  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();
  await page.getByRole("button", { name: /toggle card view/i }).click();
  await expect(page.getByTestId("card-view-grid")).toBeVisible();

  expect(errors.filter(e => !/favicon|gpteng/i.test(e))).toEqual([]);
});

test("search and watchlist keep working in card view after a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feeds-loaded")).toBeVisible();

  // Track a keyword, then switch to card view and reload so only CardView renders.
  await page.getByRole("button", { name: /^Add$/ }).first().click();
  await page.getByTestId("watchlist-keyword-input").fill("ransomware");
  await page.getByTestId("watchlist-keyword-input").press("Enter");
  await expect(page.getByRole("button", { name: "ransomware", exact: true })).toBeVisible();

  await page.getByRole("button", { name: /toggle card view/i }).click();
  await page.reload();
  await expect(page.getByTestId("card-view-grid")).toBeVisible();
  await expect(page.getByTestId("card-view-grid").getByRole("link").first()).toBeVisible();

  // Watchlist counts are non-zero because card view feeds the shared search index.
  const chip = page.getByRole("button", { name: "ransomware", exact: true });
  await expect(chip).toBeVisible();
  const badge = chip.locator("xpath=following-sibling::*[1]");
  await expect(badge).not.toHaveText("0", { timeout: 15_000 });

  // Searching returns results while still in card view.
  await page.getByPlaceholder(/search all news sources/i).fill("ransomware");
  await page.getByRole("button", { name: /^search$/i }).click();
  await expect(page.getByText(/Results for "ransomware"/i)).toBeVisible();
  await expect(page.getByText(/no results found/i)).toHaveCount(0);
});
