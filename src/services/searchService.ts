import { RssItem, SearchResult } from "@/types";
import { updateWatchlistSearchIndex } from "./watchlistService";

// In-memory search index since we don't have a real Algolia account setup
let searchIndex: RssItem[] = [];

const MAX_INDEX_SIZE = 5000;

/** Items with a blocked link all share "#", so include the title in the identity. */
const identityOf = (item: RssItem) => `${item.link || ""}::${item.title || ""}`;

// Add items to the search index
export const addToSearchIndex = (items: RssItem[]) => {
  if (!Array.isArray(items) || items.length === 0) return;

  const seen = new Set(searchIndex.map(identityOf));
  const newItems: RssItem[] = [];

  for (const item of items) {
    if (!item || !item.title) continue;
    const identity = identityOf(item);
    if (seen.has(identity)) continue;
    seen.add(identity);
    newItems.push(item);
  }

  if (newItems.length === 0) return;

  searchIndex = [...searchIndex, ...newItems].slice(-MAX_INDEX_SIZE);

  // Update watchlist service with the new index
  updateWatchlistSearchIndex(searchIndex);
};

/** Exposes the current index (used by tests and the watchlist). */
export const getSearchIndexSize = (): number => searchIndex.length;

/** Clears the index — used when resetting state and in tests. */
export const clearSearchIndex = () => {
  searchIndex = [];
  updateWatchlistSearchIndex(searchIndex);
};

// Simple search function to filter items
export const searchItems = (query: string): SearchResult[] => {
  if (!query?.trim()) return [];

  const lowerQuery = query.trim().toLowerCase();

  return searchIndex
    .filter(item =>
      item.title?.toLowerCase().includes(lowerQuery) ||
      item.contentSnippet?.toLowerCase().includes(lowerQuery)
    )
    .map(item => ({
      title: item.title,
      link: item.link,
      pubDate: item.pubDate,
      contentSnippet: item.contentSnippet,
      source: item.feedTitle || item.source || 'Unknown'
    }));
};
