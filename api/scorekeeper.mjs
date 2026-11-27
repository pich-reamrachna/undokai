import { readFile } from "node:fs/promises";
import verifyPassword from "../scorekeeper/access.cjs";
import { finalResults, normalizeDraft } from "../scorekeeper/scoring.mjs";
import { getDraft, getSavedResults, getVisibility, saveDraft, saveResults, setVisibility } from "../server/results-store.mjs";

const headers = { "Cache-Control": "private, no-store" };
const files = {
  index: [new URL("../scorekeeper/index.html", import.meta.url), "text/html"],
  "editor.mjs": [new URL("../scorekeeper/editor.mjs", import.meta.url), "text/javascript"],
  "scoring.mjs": [new URL("../scorekeeper/scoring.mjs", import.meta.url), "text/javascript"],
  preview: [new URL("../dist/results.html", import.meta.url), "text/html"],
};

async function update(request, origin, asset) {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { ...headers, Allow: "POST" } });
  }
  if (request.headers.get("origin") !== origin || request.headers.get("content-type") !== "application/json") {
    return new Response(null, { status: 403, headers });
  }
  const body = await request.text();
  if (body.length > 16_384) return new Response(null, { status: 413, headers });
  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400, headers });
  }
  if (asset === "draft") {
    const { draft, revision } = payload ?? {};
    if (!draft || typeof draft !== "object" || Array.isArray(draft) ||
        (revision !== null && (typeof revision !== "string" || revision.length !== 36))) {
      return new Response(null, { status: 400, headers });
    }
    const saved = await saveDraft(normalizeDraft(draft), revision);
    return saved ? Response.json({ revision: saved.revision }, { headers }) :
      new Response(null, { status: 409, headers });
  }
  if (asset === "visibility") {
    if (typeof payload?.active !== "boolean") return new Response(null, { status: 400, headers });
    if (!await setVisibility(payload.active)) return new Response(null, { status: 409, headers });
    return Response.json(await getVisibility(), { headers });
  }
  const snapshot = finalResults(payload);
  if (!snapshot) return new Response(null, { status: 422, headers });
  await saveResults(snapshot);
  return new Response(null, { status: 204, headers });
}

export default {
  async fetch(request) {
    const password = process.env.SCOREKEEPER_PASSWORD;
    if (!password) return new Response("The cloud scorekeeper is not configured.", { status: 503, headers });
    if (!verifyPassword(request.headers.get("authorization"), password)) {
      return new Response("Organizer password required.", {
        status: 401,
        headers: { ...headers, "WWW-Authenticate": 'Basic realm="Undokai scorekeeper", charset="UTF-8"' },
      });
    }
    const url = new URL(request.url);
    const asset = url.searchParams.get("asset") ?? "index";
    try {
      if (asset === "visibility" && request.method === "GET") {
        return Response.json(await getVisibility(), { headers });
      }
      if (asset === "draft" && request.method === "GET") return Response.json(await getDraft(), { headers });
      if (asset === "publish" || asset === "visibility" || asset === "draft") return await update(request, url.origin, asset);
      if (asset === "snapshot" && request.method === "GET") {
        const snapshot = await getSavedResults();
        if (!snapshot) return new Response(null, { status: 404, headers });
        return new Response(snapshot, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
      }
      if (!Object.hasOwn(files, asset)) return new Response(null, { status: 404, headers });
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response(null, { status: 405, headers: { ...headers, Allow: "GET, HEAD" } });
      }
      const [file, type] = files[asset];
      let content = request.method === "HEAD" ? null : await readFile(file, "utf8");
      if (content && asset === "index") content = content.replace('data-release-mode="local"', 'data-release-mode="cloud"');
      if (content && asset === "preview") content = content.replace('<body ', '<body data-results-source="/scorekeeper/snapshot" ');
      return new Response(content, { headers: { ...headers, "Content-Type": type + "; charset=utf-8" } });
    } catch {
      return new Response("The cloud scorekeeper is temporarily unavailable.", { status: 503, headers });
    }
  },
};
