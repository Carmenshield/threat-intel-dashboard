import { RssItem } from "@/types";

const PREFIX = "feed-cache:";
const MAX_ITEMS = 100;

export interface CachedFeed {
  items: RssItem[];
  fetchedAt: number;
}

const keyFor = (feedUrl: string) => `${PREFIX}${feedUrl.trim().toLowerCase()}`;

export const saveFeedCache = (feedUrl: string, items: RssItem[]): number => {
  const fetchedAt = Date.now();
  try {
    const payload: CachedFeed = { items: items.slice(0, MAX_ITEMS), fetchedAt };
    localStorage.setItem(keyFor(feedUrl), JSON.stringify(payload));
  } catch (e) {
    console.warn("Failed to cache feed", feedUrl, e);
  }
  return fetchedAt;
};

export const readFeedCache = (feedUrl: string): CachedFeed | null => {
  try {
    const raw = localStorage.getItem(keyFor(feedUrl));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedFeed;
    if (!parsed || !Array.isArray(parsed.items) || typeof parsed.fetchedAt !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
};

export const formatLastUpdated = (timestamp?: number): string => {
  if (!timestamp) return "";
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
};
