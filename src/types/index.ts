
export interface RssItem {
  title: string;
  link: string;
  pubDate?: string;
  content?: string;
  contentSnippet?: string;
  creator?: string;
  isoDate?: string;
  categories?: string[];
  guid?: string;
  source?: string;
  isLinkSafe?: boolean;
  imageUrl?: string;
  feedTitle?: string;
}

export interface RssFeed {
  items: RssItem[];
  feedUrl: string;
  title: string;
  description?: string;
  link?: string;
  loading: boolean;
  error: boolean;
  refetch?: () => void;
  /** Timestamp (ms) of the last successful fetch, if known */
  lastUpdated?: number;
  /** True when items come from a stored snapshot instead of the current live request */
  isStale?: boolean;
  /** True when the latest live fetch failed, even if cached items are available */
  fetchFailed?: boolean;
}

export interface FeedWidgetProps {
  feedUrl: string;
  title: string;
  description?: string;
  limit?: number;
  onConfigChange?: (config: { feedUrl: string; title: string; description?: string }) => void;
  onDelete?: () => void;
  onLoadingChange?: (isLoading: boolean) => void;
}

export interface SearchResult {
  title: string;
  link: string;
  pubDate?: string;
  contentSnippet?: string;
  source: string;
}
