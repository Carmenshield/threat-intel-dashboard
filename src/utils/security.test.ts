import { describe, it, expect } from "vitest";
import {
  isUrlSafe,
  validateFeedUrl,
  sanitizeText,
  createSafeLink,
  isPrivateHost,
  decodeHtmlEntities,
} from "@/utils/security";

describe("isUrlSafe", () => {
  it("accepts http and https URLs", () => {
    expect(isUrlSafe("https://example.com/feed")).toBe(true);
    expect(isUrlSafe("http://example.com/feed")).toBe(true);
  });

  it("blocks dangerous protocols and junk", () => {
    expect(isUrlSafe("javascript:alert(1)")).toBe(false);
    expect(isUrlSafe("JavaScript:alert(1)")).toBe(false);
    expect(isUrlSafe("data:text/html,<script>")).toBe(false);
    expect(isUrlSafe("file:///etc/passwd")).toBe(false);
    expect(isUrlSafe("")).toBe(false);
    expect(isUrlSafe("not a url")).toBe(false);
  });
});

describe("isPrivateHost", () => {
  it("flags loopback and private IP literals", () => {
    ["localhost", "127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.4.4", "169.254.1.1", "::1"].forEach(host =>
      expect(isPrivateHost(host)).toBe(true)
    );
  });

  it("does not flag public hosts that merely start with private digits", () => {
    ["10minutemail.com", "172solutions.io", "example.com", "8.8.8.8", "172.32.0.1"].forEach(host =>
      expect(isPrivateHost(host)).toBe(false)
    );
  });
});

describe("validateFeedUrl", () => {
  it("accepts real feed URLs", () => {
    expect(validateFeedUrl("https://www.bleepingcomputer.com/feed/")).toEqual({ isValid: true });
    expect(validateFeedUrl("https://10minutemail.com/feed").isValid).toBe(true);
  });

  it("rejects empty, unsafe and private URLs", () => {
    expect(validateFeedUrl("").isValid).toBe(false);
    expect(validateFeedUrl("javascript:alert(1)").isValid).toBe(false);
    expect(validateFeedUrl("http://127.0.0.1/feed").isValid).toBe(false);
    expect(validateFeedUrl("http://localhost:8080/feed").isValid).toBe(false);
  });
});

describe("decodeHtmlEntities", () => {
  it("decodes numeric and named entities", () => {
    expect(decodeHtmlEntities("Patch now &#8230;")).toBe("Patch now \u2026");
    expect(decodeHtmlEntities("A &amp; B &rsquo;s")).toBe("A & B \u2019s");
    expect(decodeHtmlEntities("hex &#x2026;")).toBe("hex \u2026");
  });

  it("leaves unknown entities untouched", () => {
    expect(decodeHtmlEntities("&nope; stays")).toBe("&nope; stays");
  });
});

describe("sanitizeText", () => {
  it("strips markup, scripts and event handlers", () => {
    expect(sanitizeText('<a href="#" onclick="x()">Zero day</a>')).toBe("Zero day");
    expect(sanitizeText("javascript:alert(1)")).toBe("alert(1)");
  });

  it("decodes entities so readers never see raw codes", () => {
    expect(sanitizeText("CISA warns &#8230; patch &amp; reboot")).toBe("CISA warns \u2026 patch & reboot");
  });

  it("removes tags revealed after decoding", () => {
    expect(sanitizeText("&lt;script&gt;bad&lt;/script&gt;")).toBe("bad");
  });

  it("handles empty input", () => {
    expect(sanitizeText("")).toBe("");
    expect(sanitizeText(undefined as unknown as string)).toBe("");
  });
});

describe("createSafeLink", () => {
  it("passes through safe links", () => {
    const link = createSafeLink("https://example.com/story", "<b>Story</b>");
    expect(link).toEqual({ href: "https://example.com/story", text: "Story", isSafe: true });
  });

  it("neutralises unsafe links", () => {
    const link = createSafeLink("javascript:alert(1)", "Story");
    expect(link.isSafe).toBe(false);
    expect(link.href).toBe("#");
  });
});
