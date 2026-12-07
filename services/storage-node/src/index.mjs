import http from "node:http";
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createWriteStream, createReadStream } from "node:fs";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getNodeIdentity } from "./identity.mjs";

const ROOT = process.cwd();
const DATA = path.join(os.homedir(), "BLACKFJORD-NODE-DATA");
const OBJECTS = path.join(DATA, "objects");
const ID_FILE = path.join(DATA, ".blackfjord-node-id");
const TICKET_PUBLIC_KEY_FILE = path.join(DATA, ".gateway-ticket-public.pem");
const HOST = "127.0.0.1";
const PORT = 8790;
const MAX_UPLOAD = 1024 * 1024 * 1024;
const APP_ORIGIN = "https://vault.blackfjord.at";

const envText = await fs.readFile(path.join(ROOT, "apps/web/.env.local"), "utf8");

function envValue(name) {
  const line = envText.split(/\r?\n/).find(x => x.trim().startsWith(name + "="));
  if (!line) throw new Error(`${name} fehlt in apps/web/.env.local`);
  return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
}

const SUPABASE_URL = envValue("VITE_SUPABASE_URL");
const PUBLISHABLE_KEY = envValue("VITE_SUPABASE_PUBLISHABLE_KEY");
const NODE_ID = (await fs.readFile(ID_FILE, "utf8")).trim();
const TICKET_PUBLIC_KEY = await fs.readFile(TICKET_PUBLIC_KEY_FILE, "utf8");

await fs.mkdir(OBJECTS, { recursive: true, mode: 0o700 });
await fs.chmod(OBJECTS, 0o700);

function json(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(data));
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin === APP_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", APP_ORIGIN);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-BF-Capability");
    res.setHeader("Vary", "Origin");
  }
}

async function supabase(pathname, token, options = {}) {
  const response = await fetch(SUPABASE_URL + pathname, {
    ...options,
    headers: {
      apikey: PUBLISHABLE_KEY,
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });

  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }

  if (!response.ok) {
    const error = new Error("Supabase request failed");
    error.status = response.status;
    throw error;
  }
  return data;
}

function bearer(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  return match?.[1] || null;
}

async function authenticate(req) {
  const token = bearer(req);
  if (!token) return null;

  let user;
  try {
    user = await supabase("/auth/v1/user", token);
  } catch {
    return null;
  }

  if (!user?.id) return null;

  const nodes = await supabase(
    `/rest/v1/storage_nodes?owner_id=eq.${encodeURIComponent(user.id)}` +
    `&node_id=eq.${encodeURIComponent(NODE_ID)}&status=eq.online&select=id&limit=1`,
    token
  );

  if (!Array.isArray(nodes) || !nodes[0]?.id) return null;

  return { user, token, storageNodeId: nodes[0].id };
}


async function verifyCapability(req, session, expectedScope) {
  try {
    const token = req.headers["x-bf-capability"];
    if (typeof token !== "string") return false;

    const parts = token.split(".");
    if (parts.length !== 2) return false;

    const payloadBytes = Buffer.from(parts[0], "base64url");
    const signature = Buffer.from(parts[1], "base64url");
    const claims = JSON.parse(payloadBytes.toString("utf8"));

    const now = Math.floor(Date.now() / 1000);

    if (
      claims.iss !== "blackfjord-mesh-gateway" ||
      claims.aud !== "blackfjord-storage-node" ||
      claims.sub !== session.user.id ||
      claims.nodeId !== NODE_ID ||
      claims.storageNodeId !== session.storageNodeId ||
      claims.scope !== expectedScope ||
      !Number.isInteger(claims.iat) ||
      !Number.isInteger(claims.exp) ||
      claims.iat > now + 30 ||
      claims.exp <= now ||
      claims.exp - now > 180 ||
      typeof claims.jti !== "string" ||
      !claims.jti
    ) return false;

    const publicKey = crypto.createPublicKey(TICKET_PUBLIC_KEY);
    const signatureValid = crypto.verify(
      null,
      Buffer.from(parts[0], "utf8"),
      publicKey,
      signature
    );

    if (!signatureValid) return false;

    // Jede vom Gateway ausgestellte Capability-ID darf nur einmal verwendet werden.
    try {
      await supabase("/rest/v1/storage_capability_uses", session.token, {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          jti: claims.jti,
          owner_id: session.user.id,
          expires_at: new Date(claims.exp * 1000).toISOString()
        })
      });
      return true;
    } catch {
      return false;
    }
  } catch {
    return false;
  }
}

function objectPath(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Invalid object ID");
  }
  return path.join(OBJECTS, id.slice(0, 2), `${id}.blob`);
}

async function storeObject(input) {
  const id = crypto.randomUUID();
  const destination = objectPath(id);
  await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });

  const temporary = `${destination}.${crypto.randomUUID()}.tmp`;
  const hash = crypto.createHash("sha256");
  let size = 0;

  const meter = new Transform({
    transform(chunk, encoding, callback) {
      size += chunk.length;
      if (size > MAX_UPLOAD) {
        callback(new Error("Upload limit exceeded"));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    }
  });

  try {
    await pipeline(
      input,
      meter,
      createWriteStream(temporary, { flags: "wx", mode: 0o600 })
    );
    await fs.chmod(temporary, 0o600);
    await fs.rename(temporary, destination);
    return { id, size, sha256: hash.digest("hex") };
  } catch (error) {
    await fs.unlink(temporary).catch(() => {});
    throw error;
  }
}

async function findObject(id, session) {
  const rows = await supabase(
    `/rest/v1/storage_objects?owner_id=eq.${encodeURIComponent(session.user.id)}` +
    `&storage_node_id=eq.${encodeURIComponent(session.storageNodeId)}` +
    `&object_key=eq.${encodeURIComponent(id)}&select=object_key,byte_size&limit=1`,
    session.token
  );
  return Array.isArray(rows) ? rows[0] : null;
}

async function handle(req, res) {
  cors(req, res);

  if (req.method === "OPTIONS") {
    if (req.headers.origin && req.headers.origin !== APP_ORIGIN) {
      json(res, 403, { error: "Origin not allowed" });
    } else {
      res.writeHead(204);
      res.end();
    }
    return;
  }

  const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);

  if (req.method === "GET" && url.pathname === "/health") {
    json(res, 200, { service: "BLACKFJORD STORAGE NODE", status: "ok" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/info") {
    const infoSession = await authenticate(req);
    if (!infoSession) {
      json(res, 401, { error: "Authentication required" });
      return;
    }

    const stats = await fs.statfs(DATA);
    const total = Number(stats.blocks) * Number(stats.bsize);
    const free = Number(stats.bavail) * Number(stats.bsize);
    const identity = await getNodeIdentity(DATA, NODE_ID);

    json(res, 200, {
      nodeId: NODE_ID,
      fingerprint: identity.fingerprint,
      platform: "macos",
      nodeVersion: process.version,
      storage: {
        totalBytes: total,
        usedBytes: total - free,
        freeBytes: free
      }
    });
    return;
  }

  const session = await authenticate(req);
  if (!session) {
    json(res, 401, { error: "Authentication required or node offline" });
    return;
  }

  let requiredScope = null;

  if (req.method === "POST" && url.pathname === "/objects") {
    requiredScope = "upload";
  } else if (req.method === "GET" && /^\/objects\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(url.pathname)) {
    requiredScope = "read";
  } else if (req.method === "DELETE" && /^\/objects\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(url.pathname)) {
    requiredScope = "delete";
  }

  if (requiredScope && !(await verifyCapability(req, session, requiredScope))) {
    json(res, 403, { error: "Valid storage capability required" });
    return;
  }

  if (req.method === "POST" && url.pathname === "/objects") {
    let stored;
    try {
      stored = await storeObject(req);
    } catch (error) {
      if (error.message === "Upload limit exceeded") {
        json(res, 413, { error: "Upload too large" });
      } else {
        throw error;
      }
      return;
    }

    try {
      await supabase("/rest/v1/storage_objects", session.token, {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          owner_id: session.user.id,
          object_key: stored.id,
          byte_size: stored.size,
          sha256_hex: stored.sha256,
          storage_node_id: session.storageNodeId
        })
      });
    } catch (error) {
      await fs.unlink(objectPath(stored.id)).catch(() => {});
      throw error;
    }

    json(res, 201, {
      id: stored.id,
      size: stored.size,
      sha256: stored.sha256,
      nodeId: NODE_ID
    });
    return;
  }

  const match = /^\/objects\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(url.pathname);
  if (!match) {
    json(res, 404, { error: "Not found" });
    return;
  }

  const id = match[1];
  const record = await findObject(id, session);

  if (!record) {
    json(res, 404, { error: "Object not found" });
    return;
  }

  const filename = objectPath(id);

  if (req.method === "GET") {
    let details;
    try {
      details = await fs.stat(filename);
    } catch (error) {
      if (error.code === "ENOENT") {
        json(res, 404, { error: "Stored object file not found" });
        return;
      }
      throw error;
    }

    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": details.size,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    await pipeline(createReadStream(filename), res);
    return;
  }

  if (req.method === "DELETE") {
    // Erst Datei entfernen. Bei einem fehlenden Blob wird der Metadatensatz
    // trotzdem bereinigt; bei anderen Dateisystemfehlern bleibt er erhalten.
    try {
      await fs.unlink(filename);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }

    await supabase(
      `/rest/v1/storage_objects?owner_id=eq.${encodeURIComponent(session.user.id)}` +
      `&storage_node_id=eq.${encodeURIComponent(session.storageNodeId)}` +
      `&object_key=eq.${encodeURIComponent(id)}`,
      session.token,
      { method: "DELETE" }
    );
    json(res, 200, { deleted: true });
    return;
  }

  json(res, 405, { error: "Method not allowed" });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(error => {
    console.error("Node API:", error.message);
    if (!res.headersSent) json(res, 500, { error: "Storage operation failed" });
    else res.destroy();
  });
});

server.listen(PORT, HOST, () => {
  console.log("BLACKFJORD STORAGE NODE API gestartet");
  console.log(`Lokal: http://${HOST}:${PORT}`);
  console.log(`Daten: ${OBJECTS}`);
});
