const resultsKey = "undokai:2026:published-results";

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

export async function publishResults(snapshot) {
  if (await redis(["SET", resultsKey, JSON.stringify(snapshot)]) !== "OK") {
    throw new Error("Results were not saved.");
  }
}
