import { useQuery } from "@tanstack/react-query";
import { RssFeed, RssItem } from "@/types";
import { toast } from "@/components/ui/sonner";
import { validateFeedUrl, sanitizeText, isUrlSafe } from "@/utils/security";
import { supabase } from "@/integrations/supabase/client";
import { saveFeedCache, readFeedCache } from "@/services/feedCache";


// Fetch and parse RSS feed via server-side edge function
export const fetchRssFeed = async (feedUrl: string): Promise<RssItem[]> => {
  console.log(`Fetching RSS feed via edge function: ${feedUrl}`);
  
  const { data, error } = await supabase.functions.invoke('fetch-rss', {
    body: { url: feedUrl },
  });

  if (error) {
    throw new Error(`Edge function error: ${error.message}`);
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  const xmlContent = data?.content;
  if (!xmlContent) {
    throw new Error("Empty response from edge function");
  }

  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlContent, "text/xml");

  if (xmlDoc.querySelector("parsererror")) {
    throw new Error("Failed to parse XML content");
  }

  // Detect feed type: RSS uses <item>, Atom uses <entry>
  const rssItems = Array.from(xmlDoc.querySelectorAll("item"));
  const atomEntries = Array.from(xmlDoc.querySelectorAll("entry"));
  const isAtom = atomEntries.length > 0 && rssItems.length === 0;

  const extractAtomLink = (entry: Element): string => {
    const links = Array.from(entry.querySelectorAll("link"));
    if (links.length === 0) return "";
    // Prefer rel="alternate" or no rel attribute, and type="text/html" when present
    const alternate = links.find(l => {
      const rel = l.getAttribute("rel");
      return !rel || rel === "alternate";
    }) || links[0];
    return alternate.getAttribute("href") || alternate.textContent || "";
  };

  const source = new URL(feedUrl).hostname;

  const extractImage = (node: Element, html: string): string | undefined => {
    const attrCandidates = [
      node.querySelector("enclosure[type^='image']")?.getAttribute("url"),
      Array.from(node.getElementsByTagName("*")).find(
        el => el.nodeName.toLowerCase() === "media:content" || el.nodeName.toLowerCase() === "media:thumbnail"
      )?.getAttribute("url"),
      node.querySelector("image > url")?.textContent,
    ];
    for (const c of attrCandidates) {
      if (c && isUrlSafe(c.trim())) return c.trim();
    }
    const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (match && isUrlSafe(match[1])) return match[1];
    return undefined;
  };

  const items = (isAtom ? atomEntries : rssItems).map(node => {
    let rawTitle = "";
    let rawLink = "";
    let rawPubDate = "";
    let rawCreator = "";
    let rawContentSnippet = "";
    let rawHtml = "";

    if (isAtom) {
      rawTitle = node.querySelector("title")?.textContent || "";
      rawLink = extractAtomLink(node);
      rawPubDate = node.querySelector("updated")?.textContent ||
                   node.querySelector("published")?.textContent || "";
      rawCreator = node.querySelector("author > name")?.textContent || "";
      rawContentSnippet = node.querySelector("summary")?.textContent ||
                          node.querySelector("content")?.textContent || "";
      rawHtml = (node.querySelector("content")?.textContent || "") + (node.querySelector("summary")?.textContent || "");
    } else {
      rawTitle = node.querySelector("title")?.textContent || "";
      rawLink = node.querySelector("link")?.textContent || "";
      rawPubDate = node.querySelector("pubDate")?.textContent || "";
      rawCreator = node.querySelector("dc\\:creator")?.textContent ||
                   node.querySelector("creator")?.textContent || "";
      rawContentSnippet = node.querySelector("description")?.textContent || "";
      const encoded = Array.from(node.getElementsByTagName("*")).find(
        el => el.nodeName.toLowerCase() === "content:encoded"
      )?.textContent || "";
      rawHtml = encoded + rawContentSnippet;
    }

    const title = sanitizeText(rawTitle);
    const link = rawLink.trim();
    const pubDate = rawPubDate.trim();
    const creator = sanitizeText(rawCreator);
    const contentSnippet = sanitizeText(rawContentSnippet);

    const isLinkSafe = isUrlSafe(link);

    return {
      title,
      link: isLinkSafe ? link : "#",
      pubDate,
      creator,
      contentSnippet,
      content: sanitizeText(rawHtml),
      source,
      isLinkSafe,
      imageUrl: extractImage(node, rawHtml)
    };
  });

  // Feeds occasionally repeat entries; keep the first occurrence of each story.
  const seen = new Set<string>();
  const uniqueItems = items.filter(item => {
    const identity = `${item.link}::${item.title}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });

  console.log(`Successfully fetched ${uniqueItems.length} ${isAtom ? "Atom" : "RSS"} items from ${feedUrl}`);
  return uniqueItems;
};

// React Query hook to fetch RSS feeds
export const useFeed = (feedUrl: string, title: string, description?: string): RssFeed => {
  const urlValidation = validateFeedUrl(feedUrl);
  if (!urlValidation.isValid) {
    console.warn(`Invalid feed URL: ${feedUrl}`, urlValidation.error);
  }
  const cacheQuery = useQuery({
    queryKey: ["rssFeedSnapshot", feedUrl],
    queryFn: () => readFeedCache(feedUrl),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["rssFeed", feedUrl],
    queryFn: async () => {
      const items = await fetchRssFeed(feedUrl);
      const fetchedAt = await saveFeedCache(feedUrl, items);
      return { items, fetchedAt };
    },
    staleTime: 5 * 60 * 1000,
    refetchInterval: 15 * 60 * 1000,
    refetchIntervalInBackground: true,
    retry: 1,
    retryDelay: 2000,
    meta: {
      onError: () => {
        toast.error(`Failed to load ${title} feed`, {
          description: "Showing cached stories if available",
        });
      }
    },
  });

  // Show the last successful snapshot while live data is loading or unavailable.
  const cached = cacheQuery.data;
  const usingCache = !data && !!cached && cached.items.length > 0;

  return {
    items: data?.items ?? (usingCache ? cached.items : []),
    feedUrl,
    title,
    description,
    loading: isLoading && !usingCache,
    error: isError && !cacheQuery.isLoading && !usingCache,
    lastUpdated: data?.fetchedAt ?? cached?.fetchedAt,
    isStale: usingCache,
    fetchFailed: isError,
    refetch: () => {
      refetch();
    }
  };
};


export const defaultFeeds = [
  {
    title: "Bleeping Computer",
    url: "https://www.bleepingcomputer.com/feed/",
    description: "Latest cybersecurity news and articles"
  },
  {
    title: "Krebs on Security",
    url: "https://feeds.feedburner.com/krebsonsecurity/2p0rdzgpxcm",
    description: "In-depth security news and investigation"
  },
  {
    title: "The Hacker News",
    url: "https://feeds.feedburner.com/TheHackersNews",
    description: "Cybersecurity news and analysis"
  },
  {
    title: "CISA Advisories",
    url: "https://www.cisa.gov/uscert/ncas/current-activity.xml",
    description: "Current activity from US-CERT/CISA"
  },
  {
    title: "Dark Reading",
    url: "https://www.darkreading.com/rss.xml",
    description: "Connecting the cybersecurity community"
  },
  {
    title: "Qualys Threat Protection",
    url: "https://threatprotect.qualys.com/feed/",
    description: "Threat intelligence from Qualys"
  }
];
