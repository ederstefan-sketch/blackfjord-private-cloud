# Architecture

## Initial deployment
- Existing Mac mini is the first host.
- Node.js/TypeScript storage service, initially bound to `127.0.0.1`.
- Cloudflare Tunnel is not connected to the storage API during development.
- Supabase Auth/Postgres may provide identity and minimal technical records.
- Browser/device performs encryption and decryption.

## Trust boundaries
The storage server should receive ciphertext and opaque IDs only. The client should encrypt file contents and sensitive metadata before upload. The server necessarily observes operational metadata such as approximate object sizes, access times, IP/network information, and traffic patterns.

A web client served by infrastructure controlled by the operator can be modified to capture keys. Therefore AES alone does not prove zero knowledge. The client delivery, integrity verification, update process, and device authorization must be reviewed before making strong privacy claims.

## Storage abstraction
The API should address objects by opaque UUIDs. Physical disk paths are internal to the storage layer. Later volume management can map objects to different disks without changing the user-facing interface.

## Expansion
New volumes should be added through a registry. Migration should:
1. Copy ciphertext to the destination.
2. Verify byte count and SHA-256.
3. Update the object-to-volume mapping transactionally.
4. Retain the old copy until verification and database update succeed.
5. Remove the old copy only after a defined retention period.

An additional disk is not a backup.
