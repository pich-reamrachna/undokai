import { randomUUID } from "node:crypto";

const resultsKey = "undokai:2026:published-results";
const savedKey = "undokai:2026:saved-results";
const draftKey = "undokai:2026:organizer-draft";

async function redis(command) {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error("Results storage is not configured.");
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Results storage is unavailable.");
  const { result, error } = await response.json();
  if (error) throw new Error("Results storage rejected the command.");
  return result;
}

export function getPublishedResults() {
  return redis(["GET", resultsKey]);
}

export function getSavedResults() {
  return redis(["GET", savedKey]);
}

export async function getDraft() {
  const saved = await redis(["GET", draftKey]);
  return saved ? JSON.parse(saved) : { revision: null, draft: null };
}

export async function saveDraft(draft, previousRevision) {
  const record = { revision: randomUUID(), draft };
  const script = "local current = redis.call('GET', KEYS[1]); " +
    "local revision = current and cjson.decode(current).revision or ''; " +
    "if revision ~= ARGV[1] then return 0 end; " +
    "redis.call('SET', KEYS[1], ARGV[2]); return 1";
  const saved = await redis(["EVAL", script, 1, draftKey, previousRevision ?? "", JSON.stringify(record)]);
  return saved === 1 ? record : null;
}

export async function getVisibility() {
  const [active, saved] = await redis(["MGET", resultsKey, savedKey]);
  return { active: active !== null, saved: saved !== null };
}

export async function saveResults(snapshot) {
  if (await redis(["SET", savedKey, JSON.stringify(snapshot)]) !== "OK") {
    throw new Error("Results were not saved.");
  }
}

export async function setVisibility(active) {
  const script = active
    ? "local data = redis.call('GET', KEYS[2]); if not data then return 0 end; redis.call('SET', KEYS[1], data); return 1"
    : "local data = redis.call('GET', KEYS[1]); if data then redis.call('SET', KEYS[2], data, 'NX'); redis.call('DEL', KEYS[1]); end; return 1";
  return (await redis(["EVAL", script, 2, resultsKey, savedKey])) === 1;
}
