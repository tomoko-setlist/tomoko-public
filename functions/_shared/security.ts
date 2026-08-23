const ALLOWED_ORIGIN_HOSTS = new Set([
    "hp-setlist.com",
    "www.hp-setlist.com",
    "tomoko-duc.pages.dev",
    "localhost",
    "127.0.0.1",
]);

export const withSecurityHeaders = (
    response: Response,
    request?: Request,
): Response => {
    const next = new Response(response.body, response);
    const headers = next.headers;

    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

    if (request) {
        const url = new URL(request.url);
        if (url.protocol === "https:") {
            headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
        }
    }

    return next;
};

export const rejectDisallowedOrigin = (request: Request): Response | null => {
    const origin = request.headers.get("Origin");
    if (!origin) {
        return null;
    }
    if (isAllowedOrigin(origin, request.url)) {
        return null;
    }
    return json({ error: "Origin が許可されていません。" }, 403);
};

export const rejectInvalidJsonRequest = (
    request: Request,
    maxContentLength: number,
): Response | null => {
    const contentType = String(request.headers.get("content-type") ?? "").toLowerCase();
    if (!contentType.includes("application/json")) {
        return json({ error: "content-type は application/json を指定してください。" }, 415);
    }
    const contentLength = toFiniteInt(request.headers.get("content-length"));
    if (contentLength !== null && contentLength > maxContentLength) {
        return json({ error: "リクエストサイズが大きすぎます。" }, 413);
    }
    return null;
};

type LimitedTextReadResult =
    | { ok: true; text: string }
    | { ok: false; reason: "too_large" | "read_error" };

export type JsonObjectReadResult<T extends object> =
    | { ok: true; value: T }
    | { ok: false; response: Response };

export type JsonObjectParser<T extends object> = (
    value: Record<string, unknown>,
) => { ok: true; value: T } | { ok: false; error: string };

export const readTextStreamWithLimit = async (
    body: ReadableStream<Uint8Array> | null,
    maxBytes: number,
): Promise<LimitedTextReadResult> => {
    if (!body) return { ok: true, text: "" };

    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let byteLength = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            byteLength += value.byteLength;
            if (byteLength > maxBytes) {
                await reader.cancel().catch(() => undefined);
                return { ok: false, reason: "too_large" };
            }
            chunks.push(value);
        }
    } catch {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "read_error" };
    }

    const bytes = new Uint8Array(byteLength);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    try {
        return {
            ok: true,
            text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes),
        };
    } catch {
        return { ok: false, reason: "read_error" };
    }
};

export const readJsonObjectRequest = async <T extends object>(
    request: Request,
    maxContentLength: number,
    parser?: JsonObjectParser<T>,
): Promise<JsonObjectReadResult<T>> => {
    const invalidJson = rejectInvalidJsonRequest(request, maxContentLength);
    if (invalidJson) return { ok: false, response: invalidJson };

    const body = await readTextStreamWithLimit(request.body, maxContentLength);
    if (!body.ok) {
        return {
            ok: false,
            response:
                body.reason === "too_large"
                    ? json({ error: "リクエストサイズが大きすぎます。" }, 413)
                    : json({ error: "不正なリクエストです。" }, 400),
        };
    }

    try {
        const value = JSON.parse(body.text) as unknown;
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            return {
                ok: false,
                response: json({ error: "JSONオブジェクトを指定してください。" }, 400),
            };
        }
        if (parser) {
            const parsed = parser(value as Record<string, unknown>);
            if (!parsed.ok) {
                return {
                    ok: false,
                    response: json({ error: parsed.error }, 400),
                };
            }
            return parsed;
        }
        return { ok: true, value: value as T };
    } catch {
        return {
            ok: false,
            response: json({ error: "不正なリクエストです。" }, 400),
        };
    }
};

export const toFiniteInt = (value: unknown): number | null => {
    const num = Number(value);
    if (!Number.isFinite(num)) return null;
    return Math.trunc(num);
};

export function json(body: unknown, status: number): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
        },
    });
}

const isAllowedOrigin = (origin: string, requestUrl: string): boolean => {
    try {
        const originUrl = new URL(origin);
        const url = new URL(requestUrl);
        if (originUrl.origin === url.origin) {
            return true;
        }
        return ALLOWED_ORIGIN_HOSTS.has(originUrl.hostname.toLowerCase());
    } catch {
        return false;
    }
};
