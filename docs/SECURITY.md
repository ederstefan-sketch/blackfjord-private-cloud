# Sicherheitsmodell – Entwurf

## Kryptografie

- Pro Datei ein zufälliger Datenschlüssel (DEK).
- Dateiinhalt clientseitig mit AES-256-GCM verschlüsseln.
- Nonce/IV pro Verschlüsselung eindeutig und zufällig erzeugen; niemals mit demselben
  Schlüssel wiederverwenden.
- DEK mit einem Vault-Schlüssel verpacken (Key wrapping).
- Vault-Schlüssel nicht an den Server senden.
- Passwort nur zur Ableitung eines Schlüsselverschlüsselungsschlüssels verwenden
  (Argon2id mit geprüften Parametern und individuellem Salt).
- Recovery-Material separat erzeugen und offline sichern.
- Für Gerätefreigabe einen geprüften Public-Key-Flow definieren; keine Schlüssel
  über Klartext-API oder URL übertragen.

## Wichtige Einschränkung

AES-GCM und Argon2id sind Bausteine, keine vollständige Sicherheitsarchitektur.
Vor produktiver Nutzung sind Protokollreview, Bedrohungsmodell, Tests gegen Replay/
Manipulation, sichere Session-Verwaltung und unabhängiger Penetrationstest erforderlich.

## Passwortverlust

Ein Passwort-Reset durch den Admin darf nicht automatisch neue Schlüssel erzeugen,
die alte Daten entschlüsseln könnten. Ohne Recovery-Schlüssel oder ein bereits
autorisiertes Gerät bleiben alte Daten unwiederbringlich verschlüsselt.
