"use strict";

const http = require("node:http");
const { randomUUID } = require("node:crypto");
const { createReadStream, realpathSync } = require("node:fs");
const { readFile, realpath, rename, stat, unlink, writeFile } = require("node:fs/promises");
const { networkInterfaces } = require("node:os");
const path = require("node:path");
const { pipeline } = require("node:stream");
const verifyPassword = require("./scorekeeper/access.cjs");

const root = realpathSync(path.join(__dirname, "dist"));
const scorekeeper = realpathSync(path.join(__dirname, "scorekeeper"));
const scorekeeperPages = new Map([
  ["/scorekeeper/", "index.html"],
  ["/scorekeeper/editor.mjs", "editor.mjs"],
  ["/scorekeeper/scoring.mjs", "scoring.mjs"],
]);
const args = process.argv.slice(2);
const eventMode = args.includes("--event");
const [port = 8000, participantPort = 8080] = args.filter((arg) => arg !== "--event").map(Number);
const password = process.env.SCOREKEEPER_PASSWORD;
if (eventMode && !password) {
  console.error("Set SCOREKEEPER_PASSWORD before starting event mode.");
  process.exit(1);
}
const practiceSnapshot = path.join(root, "results.json");
const eventSnapshot = path.join(path.dirname(root), ".event-results.json");
const snapshotFile = eventMode ? eventSnapshot : practiceSnapshot;
const savedFile = path.join(path.dirname(root), eventMode ? ".event-results-preview.json" : ".results-preview.json");
let pendingWrite = Promise.resolve();
const localNetworks = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
  addresses.filter(({ family, internal }) => family === "IPv4" && !internal).map((address) => ({ ...address, name })));
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".m4a": "audio/mp4",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

async function readSnapshot(file) {
  try {
    return await readFile(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

async function visibility() {
  const [active, saved] = await Promise.all([readSnapshot(snapshotFile), readSnapshot(savedFile)]);
  return { active: active !== null, saved: saved !== null };
}

async function writeSnapshot(file, body) {
  const temporary = path.join(path.dirname(root), `.results-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, body, { flag: "wx" });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

function writeInOrder(action) {
  const result = pendingWrite.then(action);
  pendingWrite = result.catch(() => {});
  return result;
}

async function updateResults(request, response, origin, setActive) {
  if (setActive && request.method === "GET") {
    response.writeHead(200, { "Content-Type": contentTypes[".json"], "Cache-Control": "no-store" })
      .end(JSON.stringify(await visibility()));
    return;
  }
  if (request.method !== "POST") {
    response.writeHead(405, { Allow: "POST" }).end();
    return;
  }
  if (request.headers.origin !== origin || request.headers["content-type"] !== "application/json") {
    response.writeHead(403).end();
    return;
  }
  request.setEncoding("utf8");
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) {
      response.writeHead(413, { Connection: "close" }).end();
      return;
    }
  }
  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (setActive) {
    if (typeof payload?.active !== "boolean") {
      response.writeHead(400).end();
      return;
    }
    const state = await writeInOrder(async () => {
      const saved = await readSnapshot(savedFile);
      if (payload.active) {
        if (!saved) return null;
        await writeSnapshot(snapshotFile, saved);
      } else {
        const published = await readSnapshot(snapshotFile);
        if (published) {
          if (!saved) await writeSnapshot(savedFile, published);
          await unlink(snapshotFile);
        }
      }
      return visibility();
    });
    response.writeHead(state ? 200 : 409, { "Content-Type": contentTypes[".json"], "Cache-Control": "no-store" })
      .end(state ? JSON.stringify(state) : undefined);
    return;
  }
  const { finalResults } = await import("./scorekeeper/scoring.mjs");
  const snapshot = finalResults(payload);
  if (!snapshot) {
    response.writeHead(422).end();
    return;
  }

  await writeInOrder(() => writeSnapshot(savedFile, JSON.stringify(snapshot, null, 2) + "\n"));
  response.writeHead(204).end();
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return undefined;

  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

function onLocalNetwork(address) {
  if (address === "127.0.0.1") return true;
  const ipv4 = (value) => value.split(".").reduce((number, octet) => (number << 8) | Number(octet), 0);
  return localNetworks.some(({ address: local, netmask }) => {
    const mask = ipv4(netmask);
    return (ipv4(address) & mask) === (ipv4(local) & mask);
  });
}

async function serve(request, response, audienceOnly) {
  if (audienceOnly && !onLocalNetwork(request.socket.remoteAddress)) {
    response.writeHead(403).end();
    return;
  }
  const host = request.headers.host;
  const suffix = request.socket.localPort === 80 ? "" : `:${request.socket.localPort}`;
  if (!audienceOnly && host !== `localhost${suffix}` && host !== `127.0.0.1${suffix}`) {
    response.writeHead(403).end();
    return;
  }
  const origin = audienceOnly ? "http://localhost" : `http://${host}`;
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, origin).pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  const privatePage = scorekeeperPages.get(pathname);
  const organizerRoute = Boolean(privatePage) || pathname === "/scorekeeper" || pathname.startsWith("/scorekeeper/");
  if (organizerRoute && audienceOnly) {
    response.writeHead(404).end();
    return;
  }
  if (organizerRoute && eventMode && !verifyPassword(request.headers.authorization, password)) {
    response.writeHead(401, {
      "Cache-Control": "private, no-store",
      "WWW-Authenticate": 'Basic realm="Undokai scorekeeper", charset="UTF-8"',
    }).end("Organizer password required.");
    return;
  }
  if (pathname === "/scorekeeper/publish" || pathname === "/scorekeeper/visibility") {
    await updateResults(request, response, origin, pathname === "/scorekeeper/visibility");
    return;
  }
  if (pathname === "/scorekeeper") {
    response.writeHead(308, { Location: "/scorekeeper/" }).end();
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }

  if (eventMode && privatePage === "index.html") {
    const html = (await readFile(path.join(scorekeeper, privatePage), "utf8"))
      .replace('data-release-mode="local"', 'data-release-mode="live"');
    response.writeHead(200, { "Cache-Control": "private, no-store", "Content-Type": contentTypes[".html"] });
    response.end(request.method === "HEAD" ? undefined : html);
    return;
  }
  if (pathname === "/scorekeeper/preview") {
    const html = (await readFile(path.join(root, "results.html"), "utf8"))
      .replace('<body ', '<body data-results-source="/scorekeeper/snapshot" ');
    response.writeHead(200, { "Cache-Control": "private, no-store", "Content-Type": contentTypes[".html"] });
    response.end(request.method === "HEAD" ? undefined : html);
    return;
  }

  let file, size;
  try {
    const resultsFile = pathname === "/api/results" ? snapshotFile : pathname === "/scorekeeper/snapshot" ? savedFile : null;
    const directory = privatePage ? scorekeeper : root;
    const requested = pathname === "/" ? "/index.html" : pathname;
    const target = resultsFile ?? (privatePage ? path.join(scorekeeper, privatePage) : path.resolve(root, "." + requested));
    file = await realpath(target);
    const allowed = resultsFile ? file === resultsFile : file.startsWith(directory + path.sep);
    if (!allowed || (audienceOnly && file.toLowerCase() === practiceSnapshot.toLowerCase())) {
      response.writeHead(404).end();
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      response.writeHead(404).end();
      return;
    }
    size = info.size;
  } catch {
    response.writeHead(404, { "Cache-Control": "no-store" }).end();
    return;
  }

  // Video controls use byte ranges to seek without downloading the whole clip.
  const range = request.method === "GET" ? byteRange(request.headers.range, size) : undefined;
  const headers = {
    "Accept-Ranges": "bytes",
    "Cache-Control": pathname === "/api/results" || organizerRoute ? "no-store" : "no-cache",
    "Content-Type": contentTypes[path.extname(file).toLowerCase()] || "application/octet-stream",
    "Content-Length": size,
  };
  if (range === null) {
    response.writeHead(416, { ...headers, "Content-Range": `bytes */${size}`, "Content-Length": 0 }).end();
    return;
  }
  if (range) {
    headers["Content-Range"] = `bytes ${range.start}-${range.end}/${size}`;
    headers["Content-Length"] = range.end - range.start + 1;
  }
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === "HEAD" || size === 0) {
    response.end();
    return;
  }
  pipeline(createReadStream(file, range), response, () => {});
}

function startServer(port, hostname, audienceOnly, onListen) {
  const server = http.createServer((request, response) => {
    serve(request, response, audienceOnly).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  server.on("error", (error) => {
    console.error(`Could not listen on ${hostname}:${port} (${error.code}).`);
    process.exit(1);
  });
  server.listen(port, hostname, () => onListen(server.address().port));
}

startServer(port, "127.0.0.1", false, (actualPort) => {
  console.log(`Preview at http://localhost:${actualPort}/`);
});
if (eventMode) {
  startServer(participantPort, "0.0.0.0", true, (actualPort) => {
    console.log(`Participant results on port ${actualPort}`);
    for (const { name, address } of localNetworks) {
      console.log(`  ${name}: http://${address}:${actualPort}/results.html`);
    }
  });
}
