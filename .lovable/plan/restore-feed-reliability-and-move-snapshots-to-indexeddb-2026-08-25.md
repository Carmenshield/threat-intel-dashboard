# Restore feed reliability and move snapshots to IndexedDB

## Goal
Keep both feed widgets and card view populated whenever live stories or a previous snapshot are available, clearly identify cached content as stale, and replace the snapshot cache’s `localStorage` storage with IndexedDB.

## Confirmed findings
- Current live requests are succeeding for all configured feeds, and a fresh browser check rendered stories in both feed and card views; the reported all-empty state is not currently reproducible as a persistent upstream failure.
- The browser check did reveal a repeated React “Maximum update depth exceeded” error. `FeedWidget` watches an inline loading callback whose identity changes whenever `Dashboard` renders, and that callback writes a new loading-state object each time. This render loop can destabilize the dashboard and must be fixed as part of the regression.
- The existing snapshot cache is synchronous `localStorage`, while the feed hook assumes an immediate cache read. IndexedDB requires an asynchronous loading state so cached items are not mistaken for an empty feed while storage is being opened/read.

## Implementation
1. **Replace the snapshot storage layer**
   - Rework the feed cache service around a versioned IndexedDB database and a feed-snapshots object store keyed by normalized feed URL.
   - Keep the current 100-story cap and fetched timestamp.
   - Make reads and writes promise-based, handle unavailable/corrupt storage safely, and avoid a cache failure breaking live feed rendering.
   - Perform a one-time compatibility migration from existing `feed-cache:*` localStorage entries into IndexedDB, then remove only those migrated snapshot keys. User feeds, layouts, view preference, watchlist, and image cache remain untouched.

2. **Make feed state cache-aware without empty-state flashes**
   - Update `useFeed` to load its IndexedDB snapshot asynchronously alongside the live request.
   - Prefer fresh network results; on live failure, expose the last successful cached items and timestamp as stale.
   - Preserve a meaningful loading state until either live data or the cache lookup resolves, and expose an error only when both sources provide no stories.
   - Await snapshot writes after successful fetches and keep retry behavior intact.

3. **Stop the dashboard render loop**
   - Stabilize per-feed loading handlers and avoid writing loading state when the value has not changed.
   - Ensure FeedWidget’s loading notification effect cannot repeatedly trigger parent renders.
   - Keep loading totals accurate in both success and fallback-to-cache paths.

4. **Improve FeedWidget freshness display**
   - Add a prominent status row near the widget heading with an explicit `LIVE` or `STALE CACHE` indicator.
   - Display the exact local date and time for “Last updated” (including timezone), with relative age as secondary context.
   - Keep the stale warning and retry action visible when cached stories are being shown; do not show an empty/error panel while a valid snapshot exists.

5. **Re-test the complete flow**
   - Verify all configured feeds load through the server-side fetch function and render non-empty widgets.
   - Verify card view aggregates and chronologically sorts stories from every feed.
   - Simulate a failed live request after a successful fetch and confirm IndexedDB stories remain visible, are labeled stale, show the exact timestamp, and can be retried.
   - Reload the app to confirm snapshots persist, test migration from the old snapshot keys, and check that no render-loop/runtime/build errors remain.

## Technical scope
- Expected files: feed cache service, RSS hook/service, feed types if cache-loading metadata is needed, FeedWidget, and Dashboard loading-state wiring.
- No backend schema changes; the existing server-side RSS function remains the live-fetch path.
- No changes to user-feed/layout/watchlist persistence, which intentionally remain in browser `localStorage`.
