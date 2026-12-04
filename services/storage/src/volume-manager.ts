import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, stat, unlink } from "node:fs/promises";
import { join, resolve, basename } from "node:path";
import { pipeline } from "node:stream/promises";

export type Volume = {
  id: string;
  root: string;
  status: "online" | "draining" | "offline" | "disabled";
};

function assertSafeObjectKey(key: string): void {
  // Opaque object IDs only; never accept user-supplied paths or filenames.
  if (!/^[a-f0-9-]{36}$/i.test(key)) throw new Error("Invalid object key");
}

function objectPath(volume: Volume, key: string): string {
  assertSafeObjectKey(key);
  const root = resolve(volume.root);
  const target = resolve(root, "objects", key.slice(0, 2), key);
  if (!target.startsWith(root + "/")) throw new Error("Path escape blocked");
  return target;
}

async function sha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), async function* (source) {
    for await (const chunk of source) hash.update(chunk as Buffer);
  });
  return hash.digest("hex");
}

/**
 * Copies encrypted objects between volumes and verifies the ciphertext hash.
 * Database pointer updates must happen in a separate transaction only after this
 * function succeeds. This module deliberately does not decrypt file contents.
 */
export async function copyEncryptedObject(
  source: Volume,
  target: Volume,
  objectId: string
): Promise<{ sourceSha256: string; targetSha256: string; bytes: number }> {
  assertSafeObjectKey(objectId);
  if (source.status !== "online" && source.status !== "draining") {
    throw new Error("Source volume is not readable");
  }
  if (target.status !== "online") throw new Error("Target volume is not online");

  const src = objectPath(source, objectId);
  const dst = objectPath(target, objectId);

  await stat(src);
  await mkdir(resolve(dst, ".."), { recursive: true });

  const sourceSha256 = await sha256(src);
  await pipeline(createReadStream(src), createWriteStream(dst, { flags: "wx" }));
  const targetSha256 = await sha256(dst);

  if (sourceSha256 !== targetSha256) {
    await unlink(dst).catch(() => undefined);
    throw new Error("Integrity verification failed; source remains unchanged");
  }

  const info = await stat(dst);
  return { sourceSha256, targetSha256, bytes: info.size };
}
