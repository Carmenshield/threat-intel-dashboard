import React from "react";
import { useFeed } from "@/services/rssService";
import { useFeedConfigs, type FeedConfig } from "@/services/feedConfigStore";
import { isAfter, subHours } from "date-fns";
import { createSafeLink, sanitizeText } from "@/utils/security";
import { getAllWatchlistMatches } from "@/services/watchlistService";
import { RssItem } from "@/types";

interface TickerTapeProps {
  onLoadComplete?: () => void;
}

interface TickerEntry {
  title: string;
  source: string;
  link: string;
  pubDate?: string;
}

/**
 * One loader per feed. Rendering a child component per feed keeps the hook
 * order stable even when the user adds or removes feeds at runtime.
 */
const FeedLoader: React.FC<{
  feed: FeedConfig;
  onUpdate: (url: string, state: { items: RssItem[]; loading: boolean; title: string }) => void;
}> = ({ feed, onUpdate }) => {
  const { items, loading } = useFeed(feed.url, feed.title, feed.description);

  React.useEffect(() => {
    onUpdate(feed.url, { items, loading, title: feed.title });
  }, [items, loading, feed.url, feed.title, onUpdate]);

  return null;
};

const TickerTape: React.FC<TickerTapeProps> = ({ onLoadComplete }) => {
  const feeds = useFeedConfigs();
  const [store, setStore] = React.useState<Record<string, { items: RssItem[]; loading: boolean; title: string }>>({});
  const hasCalledOnLoad = React.useRef(false);

  const handleUpdate = React.useCallback(
    (url: string, state: { items: RssItem[]; loading: boolean; title: string }) => {
      setStore(prev => {
        const previous = prev[url];
        if (
          previous &&
          previous.loading === state.loading &&
          previous.title === state.title &&
          previous.items.length === state.items.length &&
          previous.items.every((it, i) => it.link === state.items[i].link)
        ) {
          return prev;
        }
        return { ...prev, [url]: state };
      });
    },
    []
  );

  const isAnyFeedLoading = feeds.some(feed => !store[feed.url] || store[feed.url].loading);

  React.useEffect(() => {
    if (!isAnyFeedLoading && !hasCalledOnLoad.current && onLoadComplete) {
      hasCalledOnLoad.current = true;
      onLoadComplete();
    }
  }, [isAnyFeedLoading, onLoadComplete]);

  const loaders = feeds.map(feed => <FeedLoader key={feed.url} feed={feed} onUpdate={handleUpdate} />);

  // Stories from all feeds published in the last 24 hours
  const twentyFourHoursAgo = subHours(new Date(), 24);

  const recentFeedItems: TickerEntry[] = Object.values(store).flatMap(entry =>
    entry.items
      .filter(item => {
        if (!item.pubDate) return false;
        const itemDate = new Date(item.pubDate);
        if (Number.isNaN(itemDate.getTime())) return false;
        return isAfter(itemDate, twentyFourHoursAgo);
      })
      .map(item => ({
        title: item.title,
        source: entry.title,
        link: item.link,
        pubDate: item.pubDate,
      }))
  );

  // Watchlist matches (all time, not just last 24 hours)
  const watchlistMatches: TickerEntry[] = getAllWatchlistMatches().map(item => ({
    title: item.title,
    source: `${item.feedTitle || item.source} (Watchlist)`,
    link: item.link,
    pubDate: item.pubDate,
  }));

  const seen = new Set<string>();
  const tickerItems = [...recentFeedItems, ...watchlistMatches].filter(item => {
    const identity = `${item.link}::${item.title}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });

  if (isAnyFeedLoading || tickerItems.length === 0) {
    return <>{loaders}</>;
  }

  return (
    <div data-testid="ticker-tape" className="bg-yellow-400 border-y-2 border-black overflow-hidden relative">
      {loaders}
      <div className="flex animate-[scroll_30s_linear_infinite] hover:[animation-play-state:paused] whitespace-nowrap">
        {/* Duplicate content for seamless loop */}
        {[...tickerItems, ...tickerItems].map((item, index) => {
          const safeLink = createSafeLink(item.link, item.title);
          const safeTitle = sanitizeText(item.title);
          const safeSource = sanitizeText(item.source);

          return (
            <div key={`${item.link}-${index}`} className="inline-flex items-center px-8 py-2">
              <span className="text-black font-medium text-sm">
                <span className="font-bold text-xs uppercase tracking-wide">{safeSource}:</span>{" "}
                {safeLink.isSafe ? (
                  <a href={safeLink.href} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    {safeTitle}
                  </a>
                ) : (
                  <span className="text-red-600">{safeTitle} (Link Blocked)</span>
                )}
              </span>
              <span className="mx-4 text-black">•</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default TickerTape;
