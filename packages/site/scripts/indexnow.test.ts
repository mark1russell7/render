import { describe, expect, it } from "vitest";
import { isAccepted, locations, notify, requestBody } from "./indexnow.ts";

const sitemap = (...urls: string[]): string => `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`;

describe("locations", () => {
  it("returns each loc address and nothing else", () => {
    expect(locations(sitemap("https://a/1", "https://a/2"))).toEqual(["https://a/1", "https://a/2"]);
    expect(locations("<urlset></urlset>")).toEqual([]);
  });
});

describe("requestBody", () => {
  it("names the host, the key, the key file and the pages", () => {
    const body = JSON.parse(requestBody(["https://h/p"], "k1", "https://h.example/render/")) as Record<string, unknown>;
    expect(body).toEqual({ host: "h.example", key: "k1", keyLocation: "https://h.example/render/k1.txt", urlList: ["https://h/p"] });
  });
});

describe("isAccepted", () => {
  it("accepts a success and the status 202, and refuses other failures", () => {
    expect(isAccepted({ ok: true, status: 200 })).toBe(true);
    expect(isAccepted({ ok: false, status: 202 })).toBe(true);
    expect(isAccepted({ ok: false, status: 403 })).toBe(false);
  });
});

describe("notify", () => {
  it("reads each sitemap of the index and posts the pages with the fetch that it gets", async () => {
    const calls: { url: string; body?: string }[] = [];
    const fake = (async (input: URL | string, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, ...(typeof init?.body === "string" ? { body: init.body } : {}) });
      if (url.endsWith("sitemap-index.xml")) return new Response(sitemap("https://s/sitemap-0.xml"));
      if (url === "https://s/sitemap-0.xml") return new Response(sitemap("https://s/a", "https://s/b"));
      return new Response("", { status: 202 });
    }) as typeof fetch;
    const result = await notify(fake);
    expect(result).toEqual({ pages: 2, status: 202, accepted: true });
    expect(calls).toHaveLength(3);
    const post = calls[2];
    expect(post?.url).toBe("https://api.indexnow.org/indexnow");
    expect((JSON.parse(post?.body ?? "{}") as { urlList: string[] }).urlList).toEqual(["https://s/a", "https://s/b"]);
  });
  it("reports a refusal of the service", async () => {
    const fake = (async (input: URL | string) =>
      String(input).endsWith("sitemap-index.xml") ? new Response(sitemap()) : new Response("", { status: 422 })) as typeof fetch;
    expect(await notify(fake)).toEqual({ pages: 0, status: 422, accepted: false });
  });
});
