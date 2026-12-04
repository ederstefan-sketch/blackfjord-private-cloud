# Architektur

## Komponenten

1. Browser-Client: UI, clientseitige Ver- und Entschlüsselung.
2. Supabase Auth: Anmeldung, E-Mail-Verifikation, Sitzungen.
3. Supabase Postgres: Benutzerzuordnung und minimale technische Metadaten.
4. Storage API auf dem Mac mini: nimmt verschlüsselte Objekte an und liefert sie nach Autorisierung aus.
5. Volume Manager: registriert Platten, prüft Verfügbarkeit und migriert verschlüsselte Objekte.
6. Cloudflare Tunnel: HTTPS-Einstieg; keine direkte SMB-/Storage-Portfreigabe.

## Vertrauensgrenzen

Der Storage-Host und der Administrator gelten als nicht vertrauenswürdig für Dateiinhalte.
Der Browser-Client ist für die Verschlüsselung zuständig. Für einen Webclient bleibt ein
Restrisiko: Ein Betreiber, der den ausgelieferten JavaScript-Code kontrolliert, könnte
manipulierten Code ausliefern. Vor einem Produktivbetrieb sind signierte, reproduzierbare
Client-Builds, unabhängige Sicherheitsprüfung und ein überprüfbarer Update-Prozess nötig.

## Datenminimierung

Klartext auf dem Server vermeiden:
- keine Dateinamen
- keine Ordnernamen
- keine Vorschaubilder
- keine MIME-Typen, sofern nicht zwingend nötig
- keine Schlüssel oder Passwörter

Technisch unvermeidbare Metadaten können sichtbar bleiben, etwa Objektgröße,
Zeitpunkt des Zugriffs, IP-/Verbindungsdaten und Speicherbelegung.
