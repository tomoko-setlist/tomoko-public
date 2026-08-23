import { json, readTextStreamWithLimit } from "../_shared/security.ts";

const NODEE_HOSTS = new Set(["nodee.net", "www.nodee.net", "n0.com"]);
const MAX_HTML_LENGTH = 512 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 10_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type NodeeServiceLink = {
    id: number;
    name: string;
    href: string;
    logoUrl: string;
};

export type NodeeMetadata = {
    artworkUrl: string | null;
    serviceLinks: NodeeServiceLink[];
};

export const onRequestGet: PagesFunction = async (context) => {
    const requestUrl = new URL(context.request.url);
    const nodeeUrl = toNodeePageUrl(requestUrl.searchParams.get("url"));
    if (!nodeeUrl) return json({ error: "Nodee URL が不正です。" }, 400);

    try {
        const response = await fetchNodeePage(nodeeUrl);
        if (!response) return json({ artworkUrl: null, serviceLinks: [] }, 200);
        if (!response.ok) return json({ artworkUrl: null, serviceLinks: [] }, 200);

        const contentLength = Number(response.headers.get("content-length") ?? 0);
        if (contentLength > MAX_HTML_LENGTH) return json({ artworkUrl: null, serviceLinks: [] }, 200);

        const htmlBody = await readTextStreamWithLimit(response.body, MAX_HTML_LENGTH);
        if (!htmlBody.ok) return json({ artworkUrl: null, serviceLinks: [] }, 200);
        const html = htmlBody.text;
        const metadata = extractNodeeMetadata(html);
        return new Response(JSON.stringify(metadata), {
            status: 200,
            headers: {
                "content-type": "application/json; charset=utf-8",
                "cache-control": metadata.artworkUrl || metadata.serviceLinks.length > 0
                    ? "public, max-age=86400, s-maxage=604800"
                    : "public, max-age=1800, s-maxage=3600",
            },
        });
    } catch {
        return json({ artworkUrl: null, serviceLinks: [] }, 200);
    }
};

const fetchNodeePage = async (initialUrl: string): Promise<Response | null> => {
    let url = initialUrl;
    for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
        const response = await fetch(url, {
            headers: {
                accept: "text/html",
                "user-agent": "ToMoKo/1.0 (+https://hp-setlist.com)",
            },
            redirect: "manual",
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!REDIRECT_STATUSES.has(response.status)) return response;

        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => undefined);
        if (!location || redirectCount === MAX_REDIRECTS) return null;
        const nextUrl = toNodeePageUrl(new URL(location, url).toString());
        if (!nextUrl) return null;
        url = nextUrl;
    }
    return null;
};

export const extractNodeeMetadata = (html: string): NodeeMetadata => {
    const artworkUrl = extractNodeeArtworkUrl(html);
    const appTag = html.match(/<div\b[^>]*\bid\s*=\s*(["'])app\1[^>]*>/iu)?.[0];
    const dataPage = appTag ? readMetaAttribute(appTag, "data-page") : null;
    if (!dataPage) return { artworkUrl, serviceLinks: [] };
    try {
        const page = JSON.parse(decodeHtmlEntities(dataPage)) as {
            props?: {
                song?: { stores?: unknown };
                album?: { stores?: unknown };
                meta?: { ogImage?: unknown };
            };
        };
        const stores = page.props?.song?.stores ?? page.props?.album?.stores;
        const serviceLinks = Array.isArray(stores)
            ? stores.flatMap((store): NodeeServiceLink[] => {
                  if (!store || typeof store !== "object") return [];
                  const candidate = store as Record<string, unknown>;
                  const id = Number(candidate.id);
                  const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
                  const href = safeNodeeDeliveryUrl(candidate.href);
                  const logoUrl = safeNodeeStoreLogoUrl(candidate.logoUrl);
                  if (!Number.isInteger(id) || id <= 0 || !name || name.length > 60 || !href || !logoUrl) return [];
                  return [{ id, name, href, logoUrl }];
              })
            : [];
        const pageArtwork = safeHttpsUrl(page.props?.meta?.ogImage);
        return { artworkUrl: pageArtwork ?? artworkUrl, serviceLinks };
    } catch {
        return { artworkUrl, serviceLinks: [] };
    }
};

export const extractNodeeArtworkUrl = (html: string): string | null => {
    const tags = html.match(/<meta\b[^>]*>/giu) ?? [];
    for (const tag of tags) {
        const property = readMetaAttribute(tag, "property") ?? readMetaAttribute(tag, "name");
        if (property?.toLowerCase() !== "og:image") continue;
        const content = readMetaAttribute(tag, "content");
        if (!content) continue;
        try {
            const url = new URL(decodeHtmlEntities(content));
            if (url.protocol === "https:") return url.toString();
        } catch {
            return null;
        }
    }
    return null;
};

const toNodeePageUrl = (value: string | null): string | null => {
    if (!value) return null;
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" || !NODEE_HOSTS.has(url.hostname.toLowerCase())) return null;
        const parts = url.pathname.split("/").filter(Boolean);
        if (parts.length !== 2 || !["s", "a"].includes(parts[0]) || !/^[a-z0-9]+$/iu.test(parts[1])) {
            return null;
        }
        url.hostname = "nodee.net";
        url.search = "";
        url.hash = "";
        return url.toString();
    } catch {
        return null;
    }
};

const readMetaAttribute = (tag: string, name: string): string | null => {
    const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, "iu"));
    return match?.[2]?.trim() || null;
};

const safeHttpsUrl = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    try {
        const url = new URL(value);
        return url.protocol === "https:" ? url.toString() : null;
    } catch {
        return null;
    }
};

const safeNodeeDeliveryUrl = (value: unknown): string | null => {
    const safeUrl = safeHttpsUrl(value);
    if (!safeUrl) return null;
    const url = new URL(safeUrl);
    if (!NODEE_HOSTS.has(url.hostname.toLowerCase())) return null;
    if (!/^\/(?:s|a)\/\d+\/d\/\d+\/?$/u.test(url.pathname)) return null;
    return url.toString();
};

const safeNodeeStoreLogoUrl = (value: unknown): string | null => {
    const safeUrl = safeHttpsUrl(value);
    if (!safeUrl) return null;
    const url = new URL(safeUrl);
    if (!NODEE_HOSTS.has(url.hostname.toLowerCase())) return null;
    if (!/^\/images\/store\/\d+\.(?:svg|png|webp)$/u.test(url.pathname)) return null;
    return url.toString();
};

const decodeHtmlEntities = (value: string): string =>
    value
        .replaceAll("&amp;", "&")
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'");
