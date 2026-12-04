import Fastify from "fastify";

const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });

app.get("/health", async () => ({
  status: "ok",
  service: "blackfjord-storage",
  mode: "development-scaffold"
}));

// Protected upload/download routes are intentionally not exposed yet.
// They must validate Supabase JWTs, enforce per-user ownership, stream ciphertext,
// apply quotas, and use opaque object IDs before being enabled.

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";

app.listen({ port, host }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
