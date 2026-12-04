# BLACKFJORD Private Cloud — Starter v1 (updated)

Development scaffold for a small, family-oriented private cloud.

## Current status
This is **not production-ready** and must not be exposed through Cloudflare Tunnel or the public internet.
The storage service stores opaque binary objects and is intended to receive ciphertext from a trusted client.
It does not yet implement end-to-end encryption, user authorization, per-user quotas, sync, backups, or a complete multi-device key-recovery flow.

## Requirements
- Node.js 20+
- npm
- Supabase project (only when implementing authentication/database integration)

## Local storage API
```bash
cd services/storage
cp .env.example .env
```
Edit `.env` and set `STORAGE_API_TOKEN` to a long random secret. Never commit `.env`.

Then:
```bash
npm install
npm run typecheck
npm run build
npm run dev
```

The API binds to `127.0.0.1:8787` by default.

### Endpoints
All endpoints, including `/health`, currently require:
`Authorization: Bearer YOUR_STORAGE_API_TOKEN`

- `GET /health`
- `POST /objects` — raw request body becomes one stored object
- `GET /objects/:uuid` — streams the object
- `DELETE /objects/:uuid` — deletes the object

The upload response contains an opaque object ID, byte size and SHA-256 digest.
The digest is for integrity checking, not encryption or authentication.

## Important security notes
- Send only client-encrypted bytes to this service.
- Do not send plaintext filenames, folder names, thumbnails, or document metadata.
- The API token is a temporary development gate, not a user identity system.
- The current service has no TLS of its own. Keep it loopback-only and access it locally.
- Do not put secrets in GitHub. `.env` is ignored.
- Admins can still inspect files on the server at the operating-system level unless client-side encryption is correctly implemented and the client code/key-delivery model is trustworthy.
- Browser-delivered JavaScript can be changed by the server operator. A credible zero-knowledge claim needs a separately reviewed client trust/update model.
- Loss of all authorized devices and recovery material may make data permanently unrecoverable.

## Planned next milestones
1. Harden and locally test storage API.
2. Design and review client-side encryption and device key management.
3. Add Supabase Auth and minimal technical metadata with strict RLS.
4. Build the private file/folder UI.
5. Add storage-volume registry and verified ciphertext migration.
6. Design independent encrypted backups before storing important data.
