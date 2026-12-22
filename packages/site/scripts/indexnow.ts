// This script tells the search engines of IndexNow (Bing, Yandex and others) about each page of the deployed site.
// The Pages workflow starts it after each deployment. The key file in public/ proves that the site owns the key.
//   node packages/site/scripts/indexnow.ts
import { isMain } from "./is-main.ts";

const KEY = "d081d74399af0acaa87d7d6a8a8d090c";
const SITE = "https://mark1russell7.github.io/render/";

/** This function returns the address of each `<loc>` element of a sitemap text. */
export const locations = (xml: string): string[] =>
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].flatMap((m) => (m[1] === undefined ? [] : [m[1]]));

/** This function makes the body of the IndexNow request for a list of page addresses. */
export const requestBody = (urls: readonly string[], key: string = KEY, site: string = SITE): string =>
  JSON.stringify({ host: new URL(site).host, key, keyLocation: new URL(`${key}.txt`, site).href, urlList: urls });

/** This function tells if the answer of IndexNow is a success. The service answers 202 for a key that it has not checked yet. */
export const isAccepted = (response: { readonly ok: boolean; readonly status: number }): boolean =>
  response.ok || response.status === 202;

export interface NotifyResult {
  readonly pages: number;
  readonly status: number;
  readonly accepted: boolean;
}

/** This function reads the sitemap of the site and tells IndexNow. The fetch is a parameter. */
export async function notify(fetcher: typeof fetch = fetch): Promise<NotifyResult> {
  const index = await (await fetcher(new URL("sitemap-index.xml", SITE))).text();
  const urls: string[] = [];
  for (const map of locations(index)) urls.push(...locations(await (await fetcher(map)).text()));
  const response = await fetcher("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: requestBody(urls),
  });
  return { pages: urls.length, status: response.status, accepted: isAccepted(response) };
}

if (isMain(import.meta.url)) {
  const result = await notify();
  console.info(`IndexNow: ${String(result.pages)} pages, status ${String(result.status)}`);
  if (!result.accepted) process.exitCode = 1;
}
