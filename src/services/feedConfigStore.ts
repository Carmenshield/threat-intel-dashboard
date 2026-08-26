import React from "react";
import { defaultFeeds } from "@/services/rssService";

export interface FeedConfig {
  title: string;
  url: string;
  description?: string;
  isUserAdded?: boolean;
}

const STORAGE_KEY = "dashboard-user-feeds";

export const normalizeFeedUrl = (url: string): string =>
  url.trim().toLowerCase().replace(/\/+$/, "");

const readUserFeeds = (): FeedConfig[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((f): f is FeedConfig => !!f && typeof f.url === "string" && typeof f.title === "string")
      .map(f => ({ ...f, isUserAdded: true }));
  } catch {
    return [];
  }
};

let feeds: FeedConfig[] = [...defaultFeeds.map(f => ({ ...f })), ...readUserFeeds()];
const listeners = new Set<() => void>();

const emit = () => listeners.forEach(listener => listener());

export const getFeeds = (): FeedConfig[] => feeds;

export const setFeeds = (next: FeedConfig[]) => {
  feeds = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next.filter(f => f.isUserAdded)));
  } catch (error) {
    console.warn("Failed to persist user feeds", error);
  }
  emit();
};

export const subscribeFeeds = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Test helper: reset the in-memory store from storage. */
export const resetFeedStore = () => {
  feeds = [...defaultFeeds.map(f => ({ ...f })), ...readUserFeeds()];
  emit();
};

export const useFeedConfigs = (): FeedConfig[] =>
  React.useSyncExternalStore(subscribeFeeds, getFeeds, getFeeds);
