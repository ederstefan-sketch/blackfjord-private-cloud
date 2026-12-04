# Storage layout

Default development root: `services/storage/data`

Objects are stored as:
`<storage-root>/<first-two-hex-characters>/<uuid>.blob`

The object ID is random and contains no user filename. The server API currently does not maintain a database index or user ownership mapping.

## Future multi-volume model
A future database table should map opaque object IDs to volume IDs and storage-relative keys. Do not store absolute host paths in user-facing records.

## Migration safety
Copy ciphertext, verify SHA-256 and size, update the mapping only after verification, and keep the source until the destination is confirmed. Never treat a second volume as a backup unless it has an independent backup lifecycle.
