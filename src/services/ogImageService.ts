import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import { isUrlSafe } from "@/utils/security";

const CACHE_KEY = "og-image-cache-v1";
const TTL = 7 * 24 * 60 * 60 * 1000; // 7 days
const BATCH_SIZE = 10;
const DEBOUNCE = 200;

type Entry = { img: string | null; ts: number };

let cache: Record<string, Entry> = {};
try {
  cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
} catch {
  cache = {};
}

const persist = () => {
  try {
    const entries = Object.entries(cache);
    // keep the cache bounded
    const trimmed = entries.sort((a, b) => b[1].ts - a[1].ts).slice(0, 500);
    cache = Object.fromEntries(trimmed);
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* storage full or unavailable */
  }
};

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());

const getEntry = (url: string): Entry | undefined => {
  const e = cache[url];
  if (!e) return undefined;
  if (Date.now() - e.ts > TTL) {
    delete cache[url];
    return undefined;
  }
  return e;
};

const pending = new Set<string>();
const inFlight = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

const flush = async () => {
  timer = null;
  const batch = Array.from(pending).slice(0, BATCH_SIZE);
  batch.forEach(u => {
    pending.delete(u);
    inFlight.add(u);
  });
  if (batch.length === 0) return;

  try {
    const { data, error } = await supabase.functions.invoke("fetch-og-image", {
      body: { urls: batch },
    });
    const images: Record<string, string | null> = (!error && data?.images) || {};
    for (const url of batch) {
      const img = images[url] ?? null;
      cache[url] = { img: img && isUrlSafe(img) ? img : null, ts: Date.now() };
    }
    persist();
    notify();
  } catch {
    for (const url of batch) cache[url] = { img: null, ts: Date.now() };
    notify();
  } finally {
    batch.forEach(u => inFlight.delete(u));
    if (pending.size > 0) schedule();
  }
};

const schedule = () => {
  if (timer) return;
  timer = setTimeout(flush, DEBOUNCE);
};

const request = (url: string) => {
  if (getEntry(url) || pending.has(url) || inFlight.has(url)) return;
  pending.add(url);
  schedule();
};

/**
 * Lazily resolves an article's og:image when the card becomes visible.
 * Feeds like Bleeping Computer don't embed media in their RSS, so the preview
 * image has to be read from the article page itself (server-side).
 */
export const useOgImage = (link: string | undefined, enabled: boolean) => {
  const [, setTick] = React.useState(0);

  React.useEffect(() => {
    const listener = () => setTick(t => t + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  React.useEffect(() => {
    if (!enabled || !link || link === "#" || !isUrlSafe(link)) return;
    request(link);
  }, [link, enabled]);

  if (!link) return null;
  return getEntry(link)?.img ?? null;
};
