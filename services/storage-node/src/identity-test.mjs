import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { getNodeIdentity } from "./identity.mjs";

const dataDir = path.join(
  process.env.HOME,
  "BLACKFJORD-NODE-DATA"
);

async function run() {
  const nodeId = (
    await fs.readFile(path.join(dataDir, ".blackfjord-node-id"), "utf8")
  ).trim();

  const identity = await getNodeIdentity(dataDir, nodeId);

  const privatePem = await fs.readFile(
    path.join(dataDir, ".node-private.pem"),
    "utf8"
  );

  const challenge = crypto.randomBytes(32);

  const signature = crypto.sign(
    null,
    challenge,
    privatePem
  );

  const valid = crypto.verify(
    null,
    challenge,
    identity.publicKey,
    signature
  );

  const alteredChallenge = Buffer.from(challenge);
  alteredChallenge[0] ^= 1;

  const alteredValid = crypto.verify(
    null,
    alteredChallenge,
    identity.publicKey,
    signature
  );

  console.log("===== BLACKFJORD NODE SICHERHEITSTEST =====");
  console.log("1. Node-ID vorhanden:", Boolean(nodeId) ? "OK" : "FEHLER");
  console.log("2. Öffentlicher Schlüssel vorhanden:", "OK");
  console.log("3. Signaturprüfung:", valid ? "OK" : "FEHLER");
  console.log("4. Manipulation erkannt:", !alteredValid ? "OK" : "FEHLER");
  console.log("5. Fingerabdruck:", identity.fingerprint);

  if (!valid || alteredValid) {
    throw new Error("Sicherheitstest fehlgeschlagen");
  }

  console.log("ERGEBNIS: Alle Tests bestanden");
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
