import { describe, it, expect, beforeEach } from "vitest";
import { addToSearchIndex, searchItems, clearSearchIndex, getSearchIndexSize } from "@/services/searchService";
import { getAllWatchlistMatches, getWatchlistMatches, isWatchlistMatch } from "@/services/watchlistService";
import { RssItem } from "@/types";

const item = (overrides: Partial<RssItem> = {}): RssItem => ({
  title: "Ransomware hits hospital",
  link: "https://example.com/1",
  contentSnippet: "A LockBit affiliate encrypted systems",
  source: "example.com",
  feedTitle: "Example Feed",
  pubDate: new Date().toISOString(),
  ...overrides,
});

beforeEach(() => {
  clearSearchIndex();
  localStorage.clear();
});

describe("search index", () => {
  it("finds stories by title and snippet", () => {
    addToSearchIndex([item(), item({ title: "Phishing wave", link: "https://example.com/2", contentSnippet: "credential theft" })]);
    expect(searchItems("ransomware")).toHaveLength(1);
    expect(searchItems("lockbit")).toHaveLength(1);
    expect(searchItems("phishing")[0].title).toBe("Phishing wave");
    expect(searchItems("nothing-here")).toHaveLength(0);
  });

  it("returns nothing for blank queries", () => {
    addToSearchIndex([item()]);
    expect(searchItems("")).toHaveLength(0);
    expect(searchItems("   ")).toHaveLength(0);
  });

  it("does not add duplicates on repeated feed refreshes", () => {
    addToSearchIndex([item()]);
    addToSearchIndex([item()]);
    expect(getSearchIndexSize()).toBe(1);
  });

  it("keeps distinct blocked-link stories that all share the '#' href", () => {
    addToSearchIndex([
      item({ title: "Blocked one", link: "#" }),
      item({ title: "Blocked two", link: "#" }),
    ]);
    expect(getSearchIndexSize()).toBe(2);
  });

  it("prefers the feed title as the result source", () => {
    addToSearchIndex([item()]);
    expect(searchItems("ransomware")[0].source).toBe("Example Feed");
  });
});

describe("watchlist matching", () => {
  it("counts matches per keyword from the shared index", () => {
    addToSearchIndex([
      item(),
      item({ title: "LockBit takedown", link: "https://example.com/3" }),
      item({ title: "Unrelated news", contentSnippet: "nothing", link: "https://example.com/4" }),
    ]);
    expect(getWatchlistMatches("lockbit")).toHaveLength(2);
    expect(getWatchlistMatches("")).toHaveLength(0);
  });

  it("aggregates matches for every stored keyword without duplicates", () => {
    localStorage.setItem("watchlist", JSON.stringify(["lockbit", "ransomware"]));
    addToSearchIndex([item(), item({ title: "Phishing wave", contentSnippet: "n/a", link: "https://example.com/2" })]);
    expect(getAllWatchlistMatches()).toHaveLength(1);
  });

  it("survives corrupt watchlist storage", () => {
    localStorage.setItem("watchlist", "{not json");
    expect(getAllWatchlistMatches()).toEqual([]);
    expect(isWatchlistMatch(item())).toBe(false);
  });

  it("reports single-item matches", () => {
    localStorage.setItem("watchlist", JSON.stringify(["ransomware"]));
    expect(isWatchlistMatch(item())).toBe(true);
    expect(isWatchlistMatch(item({ title: "Quiet day", contentSnippet: "" }))).toBe(false);
  });
});
