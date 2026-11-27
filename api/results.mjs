import { getPublishedResults } from "../server/results-store.mjs";

const headers = { "Cache-Control": "no-store" };

export default {
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { ...headers, Allow: "GET, HEAD" } });
    }
    try {
      const results = await getPublishedResults();
      if (results == null) return new Response(null, { status: 404, headers });
      return new Response(request.method === "HEAD" ? null : results, {
        headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
      });
    } catch {
      return new Response(null, { status: 503, headers });
    }
  },
};
