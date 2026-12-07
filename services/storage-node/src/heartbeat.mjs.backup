import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { execFileSync } from "node:child_process";
import { getNodeIdentity } from "./identity.mjs";

const ROOT = process.cwd();
const DATA = path.join(os.homedir(), "BLACKFJORD-NODE-DATA");
const API = "https://api.vault.blackfjord.at";
const KEYCHAIN_SERVICE = "at.blackfjord.vault.heartbeat";
const KEYCHAIN_ACCOUNT = os.userInfo().username;

const envText = await fs.readFile(path.join(ROOT, "apps/web/.env.local"), "utf8");

function envValue(name) {
  const line = envText.split(/\r?\n/).find(x => x.trim().startsWith(name + "="));
  if (!line) throw new Error(`${name} fehlt in apps/web/.env.local`);
  return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
}

const SUPABASE_URL = envValue("VITE_SUPABASE_URL");
const PUBLISHABLE_KEY = envValue("VITE_SUPABASE_PUBLISHABLE_KEY");

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${data.error || data.msg || data.message || "Anfrage fehlgeschlagen"}`);
  }
  return data;
}

function saveKeychain(value) {
  execFileSync("/usr/bin/security", [
    "add-generic-password", "-U",
    "-a", KEYCHAIN_ACCOUNT,
    "-s", KEYCHAIN_SERVICE,
    "-w", JSON.stringify(value)
  ], { stdio: ["ignore", "ignore", "pipe"] });
}

function readKeychain() {
  const value = execFileSync("/usr/bin/security", [
    "find-generic-password", "-a", KEYCHAIN_ACCOUNT,
    "-s", KEYCHAIN_SERVICE, "-w"
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  return JSON.parse(value);
}

async function hiddenPassword() {
  const input = process.stdin;
  if (!input.isTTY) throw new Error("Bitte die einmalige Einrichtung direkt im Terminal starten.");
  process.stdout.write("Supabase Passwort (unsichtbar): ");
  input.setRawMode(true);
  input.resume();

  return new Promise((resolve, reject) => {
    let value = "";
    const handler = chunk => {
      for (const ch of chunk.toString()) {
        if (ch === "\u0003") {
          input.removeListener("data", handler);
          input.setRawMode(false);
          reject(new Error("Abgebrochen"));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          input.removeListener("data", handler);
          input.setRawMode(false);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    input.on("data", handler);
  });
}

async function login() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const email = await rl.question("Supabase E-Mail: ");
  rl.close();

  let password = await hiddenPassword();
  const result = await request(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        apikey: PUBLISHABLE_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email, password })
    }
  );
  password = "";

  if (!result.access_token || !result.refresh_token || !result.user?.id) {
    throw new Error("Supabase-Anmeldung unvollständig");
  }

  return {
    userId: result.user.id,
    accessToken: result.access_token,
    refreshToken: result.refresh_token,
    expiresAt: Date.now() + (result.expires_in || 3600) * 1000
  };
}

let session;

if (process.argv.includes("--setup")) {
  session = await login();
  saveKeychain({
    userId: session.userId,
    refreshToken: session.refreshToken
  });
  console.log("Schlüsselbund-Anmeldung gespeichert: OK");
  console.log("Das Passwort wurde nicht gespeichert.");
  process.exit(0);
}

try {
  const stored = readKeychain();
  if (!stored.userId || !stored.refreshToken) throw new Error("Schlüsselbund-Eintrag unvollständig");
  session = {
    userId: stored.userId,
    refreshToken: stored.refreshToken,
    accessToken: "",
    expiresAt: 0
  };
} catch {
  throw new Error("Keine Heartbeat-Anmeldung im Schlüsselbund. Bitte zuerst mit --setup einrichten.");
}

async function accessToken() {
  if (Date.now() < session.expiresAt - 90000) return session.accessToken;

  const refreshed = await request(
    `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
    {
      method: "POST",
      headers: {
        apikey: PUBLISHABLE_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ refresh_token: session.refreshToken })
    }
  );

  session.accessToken = refreshed.access_token;
  session.refreshToken = refreshed.refresh_token;
  session.expiresAt = Date.now() + (refreshed.expires_in || 3600) * 1000;

  saveKeychain({
    userId: session.userId,
    refreshToken: session.refreshToken
  });

  console.log("Supabase-Sitzung erneuert: OK");
  return session.accessToken;
}

const nodeId = (await fs.readFile(path.join(DATA, ".blackfjord-node-id"), "utf8")).trim();
const identity = await getNodeIdentity(DATA, nodeId);
const privatePem = await fs.readFile(path.join(DATA, ".node-private.pem"), "utf8");

async function heartbeat() {
  const token = await accessToken();
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json"
  };

  const challenge = await request(`${API}/v1/nodes/challenge`, {
    method: "POST",
    headers,
    body: JSON.stringify({ nodeId })
  });

  if (challenge.userId !== session.userId) {
    throw new Error("Gateway-Challenge gehört zu einem anderen Benutzer");
  }

  const stats = await fs.statfs(DATA);
  const blockSize = Number(stats.bsize);
  const totalBytes = Number(stats.blocks) * blockSize;
  const usedBytes = totalBytes - Number(stats.bavail) * blockSize;
  const timestamp = Date.now();
  const nodeVersion = process.version;

  const message = [
    "BLACKFJORD-MESH-NODE-HEARTBEAT-V1",
    challenge.challengeId,
    challenge.nonce,
    session.userId,
    nodeId,
    identity.fingerprint,
    String(timestamp),
    String(totalBytes),
    String(usedBytes),
    nodeVersion
  ].join("\n");

  const signature = crypto.sign(null, Buffer.from(message, "utf8"), privatePem).toString("base64");

  const result = await request(`${API}/v1/nodes/heartbeat`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      challengeId: challenge.challengeId,
      nonce: challenge.nonce,
      nodeId,
      timestamp,
      totalBytes,
      usedBytes,
      nodeVersion,
      signature
    })
  });

  if (!result.online) throw new Error("Gateway hat den Node nicht online gesetzt");

  console.log(
    `${new Date().toLocaleString("de-AT")} – Node ONLINE – ` +
    `${(totalBytes / 1024 ** 3).toFixed(1)} GB gesamt – ` +
    `${(usedBytes / 1024 ** 3).toFixed(1)} GB belegt`
  );
}

async function main() {
  const health = await request(`${API}/health`);
  if (health.status !== "online") throw new Error("Gateway nicht erreichbar");

  console.log("Supabase-Schlüsselbund: OK");
  console.log("Gateway-Verbindung: OK");
  console.log("Node-ID:", nodeId);
  console.log("Signierte Heartbeats im 60-Sekunden-Takt.");

  while (true) {
    try {
      await heartbeat();
    } catch (error) {
      console.error("Heartbeat fehlgeschlagen:", error.message);
    }
    await new Promise(resolve => setTimeout(resolve, 60000));
  }
}

main().catch(error => {
  console.error("HEARTBEAT-START FEHLGESCHLAGEN:", error.message);
  process.exitCode = 1;
});
