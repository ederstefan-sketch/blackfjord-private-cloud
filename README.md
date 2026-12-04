# BLACKFJORD Private Cloud V1 – technisches Grundgerüst

Status: Entwicklungsgerüst, **nicht produktionsbereit**.

Ziel: privater, mandantengetrennter Dateispeicher mit clientseitiger Verschlüsselung,
lokalem Speicher auf dem Mac mini und austauschbaren Speicher-Volumes.

## Grundprinzipien

- Der Mac mini speichert ausschließlich verschlüsselte Dateiobjekte.
- Dateinamen, Ordnernamen und Dateimetadaten werden clientseitig verschlüsselt.
- Supabase Auth übernimmt die Identität; RLS schützt Kontodaten und technische Metadaten.
- Der Storage-Dienst akzeptiert nur opaque Objekt-IDs und verschlüsselte Bytes.
- Volume-Wechsel kopiert Objekte, prüft SHA-256 und schaltet erst danach um.
- Admin-Funktionen verwalten Volumes und Kontostatus, nicht Dateiinhalte oder Schlüssel.

## Geplante Laufzeit

- Web: Next.js
- Storage API: Node.js / TypeScript
- Auth: Supabase Auth
- Datenbank: Supabase Postgres für Identität und technische Zuordnung
- Dateien: lokaler Volume-Pool auf dem Mac mini
- Transport: HTTPS über den bestehenden Cloudflare Tunnel

## Noch nicht enthalten

- Kein produktiver Login-Flow
- Keine fertige Ende-zu-Ende-Verschlüsselung
- Keine Geräte-Schlüsselübergabe
- Keine fertige Sync-Engine
- Keine automatische Backup-Funktion
- Keine produktionsreife Admin-Oberfläche

Diese Teile müssen vor echten Familien- oder Kundendaten implementiert, geprüft und getestet werden.
