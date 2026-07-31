import React from "react";
import { useFeed } from "@/services/rssService";
import { RssItem } from "@/types";
import { Card } from "@/components/ui/card";
import SkeletonNews from "@/components/SkeletonNews";
import { createSafeLink } from "@/utils/security";

interface FeedConfig {
  title: string;
  url: string;
  description?: string;
}

interface CardViewProps {
  feeds: FeedConfig[];
}

const FeedLoader: React.FC<{
  feed: FeedConfig;
  onItems: (url: string, items: RssItem[], loading: boolean) => void;
}> = ({ feed, onItems }) => {
  const { items, loading } = useFeed(feed.url, feed.title, feed.description);
  React.useEffect(() => {
    onItems(feed.url, items.map(i => ({ ...i, feedTitle: feed.title })), loading);
  }, [items, loading, feed.url, feed.title, onItems]);
  return null;
};

const timeAgo = (dateString?: string) => {
  if (!dateString) return "";
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return "";
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${Math.max(mins, 1)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(d);
};

export const CardView: React.FC<CardViewProps> = ({ feeds }) => {
  const [store, setStore] = React.useState<Record<string, { items: RssItem[]; loading: boolean }>>({});

  const handleItems = React.useCallback((url: string, items: RssItem[], loading: boolean) => {
    setStore(prev => {
      const prevEntry = prev[url];
      if (prevEntry && prevEntry.loading === loading && prevEntry.items.length === items.length) return prev;
      return { ...prev, [url]: { items, loading } };
    });
  }, []);

  const allItems = React.useMemo(() => {
    return Object.values(store)
      .flatMap(entry => entry.items)
      .sort((a, b) => new Date(b.pubDate || 0).getTime() - new Date(a.pubDate || 0).getTime());
  }, [store]);

  const isLoading = feeds.some(f => !store[f.url] || store[f.url].loading);

  return (
    <div>
      {feeds.map(feed => (
        <FeedLoader key={feed.url} feed={feed} onItems={handleItems} />
      ))}

      {isLoading && allItems.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <Card key={i} className="bg-cyber-card border-cyber-accent/30 p-4">
              <SkeletonNews count={2} />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
          {allItems.map((item, idx) => {
            const safeLink = createSafeLink(item.link, item.title);
            const initial = (item.feedTitle || item.source || "?").charAt(0).toUpperCase();
            const content = (
              <Card className="h-full flex flex-col bg-cyber-card border-cyber-accent/30 overflow-hidden transition-colors hover:border-cyber-highlight/60">
                <div className="p-4 flex-1 flex flex-col">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-8 h-8 rounded-full bg-cyber-accent/30 text-cyber-highlight flex items-center justify-center text-xs font-bold shrink-0">
                      {initial}
                    </div>
                    <span className="text-xs text-gray-400 truncate">{item.feedTitle || item.source}</span>
                  </div>
                  <h3 className="font-semibold text-base text-white leading-snug line-clamp-3">
                    {item.title}
                  </h3>
                  <div className="text-xs text-gray-500 mt-2">{timeAgo(item.pubDate)}</div>
                  {!item.imageUrl && item.contentSnippet && (
                    <p className="text-xs text-gray-400 mt-2 line-clamp-3">{item.contentSnippet}</p>
                  )}
                </div>
                {item.imageUrl && (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    loading="lazy"
                    className="w-full h-40 object-cover"
                    onError={e => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                  />
                )}
              </Card>
            );

            return safeLink.isSafe ? (
              <a key={idx} href={safeLink.href} target="_blank" rel="noopener noreferrer" className="block h-full">
                {content}
              </a>
            ) : (
              <div key={idx} className="h-full">{content}</div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CardView;
