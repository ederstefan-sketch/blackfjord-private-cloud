import { randomUUID, createHash } from "node:crypto";
import { createWriteStream, createReadStream } from "node:fs";
import { stat, unlink, rename, chmod } from "node:fs/promises";
import { Transform, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { config } from "./config.js";
import { ensureObjectDirectory, getObjectPath } from "./volume-manager.js";

export interface StoredObject {
  id: string;
  size: number;
  sha256: string;
}

export async function storeObject(input: Readable): Promise<StoredObject> {
  const id = randomUUID();
  const destination = await ensureObjectDirectory(id);
  const temporary = `${destination}.${randomUUID()}.tmp`;
  let size = 0;
  const hash = createHash("sha256");

  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (size > config.maxUploadBytes) {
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
    await chmod(temporary, 0o600);
    await rename(temporary, destination);

    return { id, size, sha256: hash.digest("hex") };
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

export async function readObject(id: string): Promise<{ stream: Readable; size: number }> {
  const objectPath = getObjectPath(id);
  const details = await stat(objectPath);
  if (!details.isFile()) throw new Error("Object not found");
  return { stream: createReadStream(objectPath), size: details.size };
}

export async function deleteObject(id: string): Promise<void> {
  await unlink(getObjectPath(id));
}
