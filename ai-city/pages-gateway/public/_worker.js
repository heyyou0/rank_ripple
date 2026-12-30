// Single-origin Pages entry point. The existing Worker remains the only data,
// static-release, API and Durable Object owner. No public fetch/redirect proxy.
const PUBLIC_ORIGIN = "https://rank-ripple.pages.dev";
const OLD_ORIGIN = "https://rankripple.sooinkim2084.workers.dev";
const STATIC_TEXT_PATH = /^\/(?:$|preview\.html$|index\.html$|cafes(?:\/|$)|robots\.txt$|sitemap\.xml$)/;
const TEXT_TYPE = /^(?:text\/html|text\/plain|(?:application|text)\/xml)(?:;|$)/i;
const NO_BODY = new Set([101, 204, 205, 304]);
function unavailable(status, error) {
  return Response.json({ error }, { status, headers: {
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex"
  }});
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Other deployment URLs (including preview branches) cannot write to live data.
    if (url.hostname !== new URL(PUBLIC_ORIGIN).hostname)
      return unavailable(404, "NOT_FOUND");
    if (url.protocol !== "https:") {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 308);
    }
    if (!env.RANKRIPPLE_ORIGIN) return unavailable(503, "ORIGIN_NOT_CONFIGURED");
    const isApi = url.pathname.startsWith("/api/");
    const textCandidate = !isApi && STATIC_TEXT_PATH.test(url.pathname);
    const headers = new Headers(request.headers);
    // Client-supplied internal limiter header must never be trusted.
    headers.delete("x-rankripple-client-ip");
    if (textCandidate) {
      for (const name of ["if-none-match", "if-modified-since", "if-range", "range"])
        headers.delete(name);
    }
    let response;
    try {
      // Service binding passes the original method, body, query, auth and edge
      // headers to the existing production Worker, without a second public URL.
      response = await env.RANKRIPPLE_ORIGIN.fetch(new Request(request, { headers, redirect: "manual" }));
    } catch {
      return unavailable(503, "ORIGIN_UNAVAILABLE");
    }
    if (isApi) return response; // Never rewrite, cache, log or duplicate user records.
    const outgoing = new Headers(response.headers);
    const location = outgoing.get("location");
    if (location && (location === OLD_ORIGIN || location.startsWith(OLD_ORIGIN + "/")))
      outgoing.set("location", PUBLIC_ORIGIN + location.slice(OLD_ORIGIN.length));
    if (!textCandidate || !TEXT_TYPE.test(outgoing.get("content-type") || "") || NO_BODY.has(response.status)) {
      if (outgoing.get("location") !== location)
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers: outgoing });
      return response;
    }
    for (const name of ["content-length", "content-encoding", "etag", "last-modified", "content-md5", "digest", "accept-ranges"])
      outgoing.delete(name);
    outgoing.set("cache-control", "no-cache");
    const body = request.method === "HEAD" ? null : (await response.text()).replaceAll(OLD_ORIGIN, PUBLIC_ORIGIN);
    return new Response(body, { status: response.status, statusText: response.statusText, headers: outgoing });
  }
};
