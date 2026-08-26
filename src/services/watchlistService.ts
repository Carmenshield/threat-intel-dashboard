import { RssItem } from "@/types";

const STORAGE_KEY = "watchlist";

// Get current watchlist from localStorage
export const getWatchlist = (): string[] => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const parsed = saved ? JSON.parse(saved) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((k): k is string => typeof k === "string" && k.trim().length > 0);
  } catch {
    return [];
  }
};

const textOf = (item: RssItem) => `${item.title || ""} ${item.contentSnippet || ""}`.toLowerCase();

// Check if an RSS item matches any watchlist keywords
export const isWatchlistMatch = (item: RssItem): boolean => {
  const watchlist = getWatchlist();
  if (watchlist.length === 0) return false;

  const searchText = textOf(item);
  return watchlist.some(keyword => searchText.includes(keyword.toLowerCase()));
};

// Get all RSS items that match a specific keyword
export const getWatchlistMatches = (keyword: string): RssItem[] => {
  const trimmed = keyword?.trim().toLowerCase();
  if (!trimmed) return [];

  const seen = new Set<string>();
  return searchIndex.filter(item => {
    const identity = `${item.link || ""}::${item.title || ""}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return textOf(item).includes(trimmed);
  });
};

// Get all RSS items that match any watchlist keyword
export const getAllWatchlistMatches = (): RssItem[] => {
  const watchlist = getWatchlist();
  if (watchlist.length === 0) return [];

  const matches: RssItem[] = [];
  const seen = new Set<string>();

  searchIndex.forEach(item => {
    const identity = `${item.link || ""}::${item.title || ""}`;
    if (seen.has(identity)) return;

    const searchText = textOf(item);
    if (watchlist.some(keyword => searchText.includes(keyword.toLowerCase()))) {
      matches.push(item);
      seen.add(identity);
    }
  });

  return matches;
};

// Helper to access search index (kept in sync by searchService)
let searchIndex: RssItem[] = [];

export const updateWatchlistSearchIndex = (items: RssItem[]) => {
  searchIndex = Array.isArray(items) ? items : [];
};
