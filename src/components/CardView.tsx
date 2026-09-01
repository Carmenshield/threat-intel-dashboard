import React from "react";
import { useFeed } from "@/services/rssService";
import { RssItem } from "@/types";
import { Card } from "@/components/ui/card";
import SkeletonNews from "@/components/SkeletonNews";
import { createSafeLink } from "@/utils/security";
import { useOgImage } from "@/services/ogImageService";
import { addToSearchIndex } from "@/services/searchService";


interface FeedConfig {
  title: string;
  url: string;
  description?: string;
}

interface CardViewProps {
  feeds: FeedConfig[];
  /** Reports how many feeds have finished loading, so the dashboard header can show progress. */
  onProgress?: (loaded: number, total: number) => void;
}

const FeedLoader: React.FC<{
  feed: FeedConfig;
  onItems: (url: string, items: RssItem[], loading: boolean) => void;
}> = ({ feed, onItems }) => {
  const { items, loading } = useFeed(feed.url, feed.title, feed.description);
  React.useEffect(() => {
    const tagged = items.map(i => ({ ...i, feedTitle: feed.title }));
    if (tagged.length > 0) addToSearchIndex(tagged);
    onItems(feed.url, tagged, loading);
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

const NewsCard: React.FC<{ item: RssItem }> = ({ item }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  const needsLookup = !item.imageUrl;
  const ogImage = useOgImage(needsLookup ? item.link : undefined, visible && needsLookup);
  const [imageFailed, setImageFailed] = React.useState(false);
  const image = imageFailed ? undefined : item.imageUrl || ogImage || undefined;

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
        <h3 className="font-semibold text-base text-white leading-snug line-clamp-3">{item.title}</h3>
        <div className="text-xs text-gray-500 mt-2">{timeAgo(item.pubDate)}</div>
        {!image && item.contentSnippet && (
          <p className="text-xs text-gray-400 mt-2 line-clamp-3">{item.contentSnippet}</p>
        )}
      </div>
      {image && (
        <img
          src={image}
          alt={item.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-40 object-cover"
          onError={() => setImageFailed(true)}
        />
      )}
    </Card>
  );

  return (
    <div ref={ref} className="h-full">
      {safeLink.isSafe ? (
        <a href={safeLink.href} target="_blank" rel="noopener noreferrer" className="block h-full">
          {content}
        </a>
      ) : (
        content
      )}
    </div>
  );
};

export const CardView: React.FC<CardViewProps> = ({ feeds, onProgress }) => {
  const [store, setStore] = React.useState<Record<string, { items: RssItem[]; loading: boolean }>>({});


  const handleItems = React.useCallback((url: string, items: RssItem[], loading: boolean) => {
    setStore(prev => {
      const prevEntry = prev[url];
      const sameItems =
        prevEntry &&
        prevEntry.items.length === items.length &&
        prevEntry.items.every((it, i) => it.link === items[i].link && it.imageUrl === items[i].imageUrl);
      if (prevEntry && prevEntry.loading === loading && sameItems) return prev;
      return { ...prev, [url]: { items, loading } };
    });
  }, []);

  const allItems = React.useMemo(() => {
    const seen = new Set<string>();
    const timeOf = (value?: string) => {
      const t = new Date(value || 0).getTime();
      return Number.isNaN(t) ? 0 : t;
    };
    return Object.values(store)
      .flatMap(entry => entry.items)
      .filter(item => {
        const identity = `${item.link}::${item.title}`;
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
      })
      .sort((a, b) => timeOf(b.pubDate) - timeOf(a.pubDate));
  }, [store]);

  const isLoading = feeds.some(f => !store[f.url] || store[f.url].loading);
  const loadedCount = feeds.filter(f => store[f.url] && !store[f.url].loading).length;

  React.useEffect(() => {
    onProgress?.(loadedCount, feeds.length);
  }, [loadedCount, feeds.length, onProgress]);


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
        <div data-testid="card-view-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
          {allItems.map((item, idx) => (
            <NewsCard key={`${item.link}-${idx}`} item={item} />
          ))}
        </div>
      )}
    </div>
  );
};

export default CardView;

