# Security model and open work

## Intended properties
- File content encrypted on the user's device before upload.
- Sensitive names and folder hierarchy encrypted on the user's device.
- Server stores opaque object identifiers and ciphertext.
- Vault keys are not sent to storage API.
- Additional devices are authorized through a cryptographic key-transfer flow, not by sending plaintext passwords.

## Required design before real family data
- Use reviewed cryptographic libraries and Web Crypto primitives; do not invent cryptography.
- Use authenticated encryption such as AES-256-GCM with unique nonces per key.
- Generate random per-file data-encryption keys; wrap them with a user vault key.
- Derive password wrapping keys with a suitable password KDF such as Argon2id using reviewed implementations and parameters.
- Design recovery-key handling and device enrollment carefully.
- Encrypt filenames, folder names, and other sensitive metadata.
- Generate previews/thumbnails locally on authorized devices.
- Protect against replay, object substitution, nonce reuse, and malicious client updates.
- Add strict authorization, rate limiting, audit events that avoid secrets, and secure secret management.
- Define deletion semantics, retention, and backup behavior.

## Current scaffold limitations
The development API uses one shared bearer token. It is not a multi-user authorization system. The server does not verify that a caller owns an object. Do not expose it publicly or store important data in it.
