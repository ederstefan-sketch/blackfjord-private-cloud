import http from "node:http";
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { getNodeIdentity } from "./identity.mjs";

const DATA_DIR = path.resolve(
  process.env.BLACKFJORD_NODE_DATA ||
  path.join(os.homedir(), "BLACKFJORD-NODE-DATA")
);

const HOST = "127.0.0.1";
const PORT = Number(process.env.BLACKFJORD_NODE_PORT || 8790);
const ID_FILE = path.join(DATA_DIR, ".blackfjord-node-id");

async function getNodeId() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  try {
    return (await fs.readFile(ID_FILE, "utf8")).trim();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const id = crypto.randomUUID();
    await fs.writeFile(ID_FILE, id, { flag: "wx", mode: 0o600 });
    return id;
  }
}

async function inspectStorage() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const stats = await fs.statfs(DATA_DIR);

  const blockSize = Number(stats.bsize);
  const totalBytes = Number(stats.blocks) * blockSize;
  const freeBytes = Number(stats.bavail) * blockSize;
  const usedBytes = totalBytes - freeBytes;

  return {
    ...await getNodeIdentity(DATA_DIR, await getNodeId()),
    label: os.hostname(),
    platform: process.platform,
    architecture: process.arch,
    nodeVersion: process.version,
    dataDirectory: DATA_DIR,
    storage: { totalBytes, usedBytes, freeBytes },
    checkedAt: new Date().toISOString()
  };
}

if (process.argv.includes("--inspect")) {
  console.log(JSON.stringify(await inspectStorage(), null, 2));
} else {
  const server = http.createServer(async (request, response) => {
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Cache-Control", "no-store");

    try {
      if (request.method === "GET" && request.url === "/health") {
        response.writeHead(200);
        response.end(JSON.stringify({ status: "ok" }));
        return;
      }

      if (request.method === "GET" && request.url === "/info") {
        const info = await inspectStorage();
        response.writeHead(200);
        response.end(JSON.stringify(info));
        return;
      }

      response.writeHead(404);
      response.end(JSON.stringify({ error: "Not found" }));
    } catch (error) {
      response.writeHead(500);
      response.end(JSON.stringify({ error: "Storage inspection failed" }));
      console.error(error);
    }
  });

  server.listen(PORT, HOST, () => {
    console.log("BLACKFJORD Storage Node gestartet");
    console.log(`Lokale Adresse: http://${HOST}:${PORT}`);
    console.log(`Speicherordner: ${DATA_DIR}`);
  });
}
