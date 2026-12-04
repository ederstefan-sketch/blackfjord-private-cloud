import "dotenv/config";
import path from "node:path";

const port = Number(process.env.PORT ?? 8787);
const maxUploadBytes = Number(process.env.MAX_UPLOAD_BYTES ?? 1073741824);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}
if (!Number.isSafeInteger(maxUploadBytes) || maxUploadBytes < 1) {
  throw new Error("MAX_UPLOAD_BYTES must be a positive safe integer");
}

export const config = {
  host: process.env.HOST ?? "127.0.0.1",
  port,
  storageRoot: path.resolve(process.env.STORAGE_ROOT ?? "./data"),
  apiToken: process.env.STORAGE_API_TOKEN ?? "",
  maxUploadBytes
};

if (!config.apiToken || config.apiToken === "CHANGE_THIS_TO_A_LONG_RANDOM_SECRET") {
  throw new Error("Set a unique STORAGE_API_TOKEN in the local .env file");
}
