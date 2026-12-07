import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

export async function getNodeIdentity(dataDir, nodeId) {
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  await fs.chmod(dataDir, 0o700);

  const privatePath = path.join(dataDir, ".node-private.pem");
  const publicPath = path.join(dataDir, ".node-public.pem");

  let privatePem;
  let publicPem;

  try {
    [privatePem, publicPem] = await Promise.all([
      fs.readFile(privatePath, "utf8"),
      fs.readFile(publicPath, "utf8")
    ]);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;

    const privateExists = await fs.access(privatePath).then(() => true).catch(() => false);
    const publicExists = await fs.access(publicPath).then(() => true).catch(() => false);

    if (privateExists || publicExists) {
      throw new Error("Unvollständiges Node-Schlüsselpaar. Keine automatische Neuerstellung.");
    }

    const pair = crypto.generateKeyPairSync("ed25519");
    privatePem = pair.privateKey.export({
      type: "pkcs8",
      format: "pem"
    });
    publicPem = pair.publicKey.export({
      type: "spki",
      format: "pem"
    });

    await fs.writeFile(privatePath, privatePem, {
      flag: "wx",
      mode: 0o600
    });
    await fs.writeFile(publicPath, publicPem, {
      flag: "wx",
      mode: 0o644
    });
  }

  await fs.chmod(privatePath, 0o600);
  await fs.chmod(publicPath, 0o644);

  const publicKey = crypto.createPublicKey(publicPem);
  const fingerprint = crypto
    .createHash("sha256")
    .update(publicKey.export({ type: "spki", format: "der" }))
    .digest("hex");

  return {
    nodeId,
    fingerprint,
    publicKey: publicPem
  };
}
