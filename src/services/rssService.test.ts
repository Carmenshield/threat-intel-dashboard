import { describe, it, expect, vi, beforeEach } from "vitest";

const invoke = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));

import { fetchRssFeed, defaultFeeds } from "@/services/rssService";

const rssXml = `<?xml version="1.0"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <item>
      <title>CISA warns &#8230; patch now</title>
      <link>https://example.com/story-1</link>
      <pubDate>Tue, 25 Aug 2026 03:59:34 +0000</pubDate>
      <dc:creator>Jane Analyst</dc:creator>
      <description><![CDATA[<p>A critical bug &amp; a fix</p>]]></description>
      <enclosure type="image/jpeg" url="https://example.com/pic.jpg" />
    </item>
    <item>
      <title>Duplicate story</title>
      <link>https://example.com/story-2</link>
    </item>
    <item>
      <title>Duplicate story</title>
      <link>https://example.com/story-2</link>
    </item>
    <item>
      <title>Unsafe story</title>
      <link>javascript:alert(1)</link>
    </item>
  </channel>
</rss>`;

const atomXml = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>Atom story</title>
    <link rel="alternate" type="text/html" href="https://atom.example/story"/>
    <updated>2026-08-25T03:59:34Z</updated>
    <author><name>Atom Author</name></author>
    <summary>Atom summary</summary>
  </entry>
</feed>`;

beforeEach(() => {
  invoke.mockReset();
});

describe("fetchRssFeed", () => {
  it("parses RSS items, decodes entities and extracts images", async () => {
    invoke.mockResolvedValue({ data: { content: rssXml }, error: null });
    const items = await fetchRssFeed("https://example.com/feed");

    expect(items[0].title).toBe("CISA warns \u2026 patch now");
    expect(items[0].link).toBe("https://example.com/story-1");
    expect(items[0].creator).toBe("Jane Analyst");
    expect(items[0].contentSnippet).toBe("A critical bug & a fix");
    expect(items[0].imageUrl).toBe("https://example.com/pic.jpg");
    expect(items[0].source).toBe("example.com");
  });

  it("drops duplicate stories and blocks unsafe links", async () => {
    invoke.mockResolvedValue({ data: { content: rssXml }, error: null });
    const items = await fetchRssFeed("https://example.com/feed");

    expect(items.filter(i => i.title === "Duplicate story")).toHaveLength(1);
    const unsafe = items.find(i => i.title === "Unsafe story");
    expect(unsafe?.isLinkSafe).toBe(false);
    expect(unsafe?.link).toBe("#");
  });

  it("parses Atom feeds", async () => {
    invoke.mockResolvedValue({ data: { content: atomXml }, error: null });
    const items = await fetchRssFeed("https://atom.example/feed");

    expect(items).toHaveLength(1);
    expect(items[0].link).toBe("https://atom.example/story");
    expect(items[0].creator).toBe("Atom Author");
    expect(items[0].pubDate).toBe("2026-08-25T03:59:34Z");
  });

  it("surfaces edge function errors", async () => {
    invoke.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(fetchRssFeed("https://example.com/feed")).rejects.toThrow(/boom/);
  });

  it("surfaces upstream errors without crashing on a null payload", async () => {
    invoke.mockResolvedValue({ data: null, error: null });
    await expect(fetchRssFeed("https://example.com/feed")).rejects.toThrow(/Empty response/);

    invoke.mockResolvedValue({ data: { error: "URL host is not allowed" }, error: null });
    await expect(fetchRssFeed("https://example.com/feed")).rejects.toThrow(/not allowed/);
  });
});

describe("defaultFeeds", () => {
  it("are unique https feeds", () => {
    const urls = defaultFeeds.map(f => f.url.toLowerCase());
    expect(new Set(urls).size).toBe(urls.length);
    urls.forEach(url => expect(url.startsWith("https://")).toBe(true));
  });
});
