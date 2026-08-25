import { RssItem } from "@/types";

const PREFIX = "feed-cache:";
const MAX_ITEMS = 100;
const DB_NAME = "threat-intel-feed-cache";
const DB_VERSION = 1;
const STORE_NAME = "feed-snapshots";
const MIGRATION_KEY = "feed-cache-indexeddb-migrated";

export interface CachedFeed {
  items: RssItem[];
  fetchedAt: number;
}

const keyFor = (feedUrl: string) => `${PREFIX}${feedUrl.trim().toLowerCase()}`;

interface CachedFeedRecord extends CachedFeed {
  key: string;
}

let databasePromise: Promise<IDBDatabase> | null = null;
let migrationPromise: Promise<void> | null = null;

const openDatabase = (): Promise<IDBDatabase> => {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open feed cache"));
    request.onblocked = () => reject(new Error("Feed cache upgrade was blocked"));
  }).catch(error => {
    databasePromise = null;
    throw error;
  });

  return databasePromise;
};

const putRecord = async (record: CachedFeedRecord): Promise<void> => {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Failed to save feed cache"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Feed cache write was aborted"));
  });
};

const migrateLegacyCache = async (): Promise<void> => {
  if (migrationPromise) return migrationPromise;

  migrationPromise = (async () => {
    if (typeof localStorage === "undefined" || localStorage.getItem(MIGRATION_KEY) === "true") return;

    const migratedKeys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(PREFIX)) continue;

      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as CachedFeed;
        if (!Array.isArray(parsed.items) || typeof parsed.fetchedAt !== "number") continue;
        await putRecord({ key, items: parsed.items.slice(0, MAX_ITEMS), fetchedAt: parsed.fetchedAt });
        migratedKeys.push(key);
      } catch (error) {
        console.warn("Failed to migrate a legacy feed snapshot", error);
      }
    }

    migratedKeys.forEach(key => localStorage.removeItem(key));
    localStorage.setItem(MIGRATION_KEY, "true");
  })().catch(error => {
    migrationPromise = null;
    throw error;
  });

  return migrationPromise;
};

export const saveFeedCache = async (feedUrl: string, items: RssItem[]): Promise<number> => {
  const fetchedAt = Date.now();
  try {
    await migrateLegacyCache();
    await putRecord({ key: keyFor(feedUrl), items: items.slice(0, MAX_ITEMS), fetchedAt });
  } catch (e) {
    console.warn("Failed to cache feed", feedUrl, e);
  }
  return fetchedAt;
};

export const readFeedCache = async (feedUrl: string): Promise<CachedFeed | null> => {
  try {
    await migrateLegacyCache();
    const database = await openDatabase();
    const record = await new Promise<CachedFeedRecord | undefined>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(keyFor(feedUrl));
      request.onsuccess = () => resolve(request.result as CachedFeedRecord | undefined);
      request.onerror = () => reject(request.error ?? new Error("Failed to read feed cache"));
    });
    if (!record || !Array.isArray(record.items) || typeof record.fetchedAt !== "number") return null;
    return { items: record.items, fetchedAt: record.fetchedAt };
  } catch (error) {
    console.warn("Failed to read feed cache", feedUrl, error);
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

export const formatExactLastUpdated = (timestamp?: number): string => {
  if (!timestamp) return "Unknown";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(new Date(timestamp));
};
