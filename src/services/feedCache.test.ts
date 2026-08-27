import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { saveFeedCache, readFeedCache, formatLastUpdated, formatExactLastUpdated } from "@/services/feedCache";
import { RssItem } from "@/types";

const items: RssItem[] = [
  { title: "Story A", link: "https://example.com/a" },
  { title: "Story B", link: "https://example.com/b" },
];

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("feed cache", () => {
  it("stores and reads a snapshot", async () => {
    const fetchedAt = await saveFeedCache("https://example.com/feed", items);
    const cached = await readFeedCache("https://example.com/feed");
    expect(cached?.items).toHaveLength(2);
    expect(cached?.fetchedAt).toBe(fetchedAt);
  });

  it("treats feed URLs case-insensitively", async () => {
    await saveFeedCache("https://Example.com/Feed", items);
    const cached = await readFeedCache("https://example.com/feed");
    expect(cached?.items).toHaveLength(2);
  });

  it("returns null for unknown feeds", async () => {
    expect(await readFeedCache("https://unknown.example/feed")).toBeNull();
  });

  it("caps stored items", async () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ title: `S${i}`, link: `https://e.com/${i}` }));
    await saveFeedCache("https://example.com/many", many);
    const cached = await readFeedCache("https://example.com/many");
    expect(cached?.items.length).toBe(100);
  });
});

describe("timestamp formatting", () => {
  it("formats relative ages", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-02T12:00:00Z"));
    expect(formatLastUpdated(Date.now())).toBe("just now");
    expect(formatLastUpdated(Date.now() - 5 * 60_000)).toBe("5m ago");
    expect(formatLastUpdated(Date.now() - 3 * 3_600_000)).toBe("3h ago");
    expect(formatLastUpdated(Date.now() - 2 * 86_400_000)).toBe("2d ago");
    expect(formatLastUpdated(undefined)).toBe("");
  });

  it("formats an exact timestamp", () => {
    expect(formatExactLastUpdated(undefined)).toBe("Unknown");
    expect(formatExactLastUpdated(Date.parse("2026-01-02T12:00:00Z"))).toMatch(/2026/);
  });
});
