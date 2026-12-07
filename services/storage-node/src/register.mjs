import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { getNodeIdentity } from "./identity.mjs";

const ROOT = process.cwd();
const DATA = path.join(os.homedir(), "BLACKFJORD-NODE-DATA");
const API = "https://api.vault.blackfjord.at";

function envValue(name) {
  const content = requireEnv;
  const line = content.split(/\r?\n/).find(x => x.trim().startsWith(name + "="));
  if (!line) throw new Error(`${name} fehlt in apps/web/.env.local`);
  return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
}

const requireEnv = await fs.readFile(path.join(ROOT, "apps/web/.env.local"), "utf8");
const supabaseUrl = envValue("VITE_SUPABASE_URL");
const publishableKey = envValue("VITE_SUPABASE_PUBLISHABLE_KEY");

async function hiddenPassword() {
  process.stdout.write("Supabase Passwort (unsichtbar): ");
  const input = process.stdin;
  if (!input.isTTY) throw new Error("Bitte direkt im Terminal starten.");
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

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${data.error || data.msg || data.message || "Anfrage fehlgeschlagen"}`);
  }
  return data;
}

async function main() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const email = await rl.question("Supabase E-Mail: ");
  rl.close();

  let password = await hiddenPassword();

  const auth = await request(
    `${supabaseUrl}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email, password })
    }
  );
  password = "";

  if (!auth.access_token || !auth.user?.id) {
    throw new Error("Supabase-Anmeldung unvollständig");
  }
  console.log("1. Supabase-Anmeldung: OK");

  const nodeId = (await fs.readFile(path.join(DATA, ".blackfjord-node-id"), "utf8")).trim();
  const identity = await getNodeIdentity(DATA, nodeId);
  const privatePem = await fs.readFile(path.join(DATA, ".node-private.pem"), "utf8");

  const challenge = await request(`${API}/v1/nodes/challenge`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${auth.access_token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ nodeId })
  });

  if (challenge.userId !== auth.user.id) {
    throw new Error("Challenge gehört nicht zum angemeldeten Benutzer");
  }
  console.log("2. Gateway-Challenge: OK");

  const message = [
    "BLACKFJORD-MESH-NODE-REGISTER-V1",
    challenge.challengeId,
    challenge.nonce,
    challenge.userId,
    nodeId,
    identity.fingerprint
  ].join("\n");

  const signature = crypto.sign(null, Buffer.from(message, "utf8"), privatePem).toString("base64");

  const result = await request(`${API}/v1/nodes/register`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${auth.access_token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      challengeId: challenge.challengeId,
      nonce: challenge.nonce,
      nodeId,
      label: os.hostname(),
      platform: process.platform === "darwin" ? "macos" : process.platform,
      publicKey: identity.publicKey,
      signature
    })
  });

  console.log("3. Node-Signatur: OK");
  console.log("4. Registrierung: OK");
  console.log("Node-ID:", result.node?.node_id || nodeId);
  console.log("Status:", result.node?.status || "pending");
  console.log("Fingerabdruck:", identity.fingerprint);
  console.log("Der private Schlüssel hat den Mac mini nicht verlassen.");
}

main().catch(error => {
  console.error("NODE-REGISTRIERUNG FEHLGESCHLAGEN:", error.message);
  process.exitCode = 1;
});
