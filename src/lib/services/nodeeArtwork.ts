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

const metadataCache = new Map<string, Promise<NodeeMetadata>>();

const emptyMetadata = (): NodeeMetadata => ({ artworkUrl: null, serviceLinks: [] });

export const getNodeeMetadata = (nodeeUrl: string): Promise<NodeeMetadata> => {
    const cached = metadataCache.get(nodeeUrl);
    if (cached) return cached;

    const request = fetch(`/api/nodee-artwork?v=2&url=${encodeURIComponent(nodeeUrl)}`, {
        headers: { accept: "application/json" },
    })
        .then(async (response) => {
            if (!response.ok) return emptyMetadata();
            const result = await response.json() as { artworkUrl?: unknown; serviceLinks?: unknown };
            const artworkUrl = typeof result.artworkUrl === "string" && result.artworkUrl.startsWith("https://")
                ? result.artworkUrl
                : null;
            const serviceLinks = Array.isArray(result.serviceLinks)
                ? result.serviceLinks.flatMap((item): NodeeServiceLink[] => {
                      if (!item || typeof item !== "object") return [];
                      const candidate = item as Record<string, unknown>;
                      if (
                          !Number.isInteger(candidate.id) ||
                          typeof candidate.name !== "string" ||
                          typeof candidate.href !== "string" ||
                          typeof candidate.logoUrl !== "string" ||
                          !candidate.href.startsWith("https://nodee.net/") ||
                          !candidate.logoUrl.startsWith("https://nodee.net/images/store/")
                      ) return [];
                      return [{
                          id: candidate.id as number,
                          name: candidate.name,
                          href: candidate.href,
                          logoUrl: candidate.logoUrl,
                      }];
                  })
                : [];
            return { artworkUrl, serviceLinks };
        })
        .catch(emptyMetadata);
    metadataCache.set(nodeeUrl, request);
    return request;
};

export const getNodeeArtworkUrl = async (nodeeUrl: string): Promise<string | null> =>
    (await getNodeeMetadata(nodeeUrl)).artworkUrl;

export const clearNodeeArtworkCacheForTests = () => metadataCache.clear();
