# Speicher- und Volume-Konzept

Jedes Volume hat:
- eine zufällige `volume_id`
- einen Mount-Pfad außerhalb des App-Repositories
- einen Status (`online`, `draining`, `offline`, `disabled`)
- Kapazitäts- und Gesundheitsinformationen
- einen eindeutigen Marker zur Erkennung des richtigen Datenträgers

Objekte werden ausschließlich unter zufälligen IDs gespeichert, niemals unter
Benutzernamen oder Dateinamen.

## Migration

1. Quell- und Zielvolume prüfen.
2. Zielvolume als `draining`/Migrationsziel markieren.
3. Objektdateien kopieren.
4. SHA-256 der Quelle und des Ziels vergleichen.
5. Datenbank-Zuordnung in einer Transaktion auf das Zielvolume umstellen.
6. Erst nach erfolgreicher Prüfung alte Kopie löschen.
7. Bei Fehlern bleibt die Quelle maßgeblich und unverändert.

Niemals eine Platte abziehen, solange sie noch als aktives Volume oder als einzige
Kopie eines Objekts registriert ist.

## Backup

Ein zweites Volume ist nicht automatisch ein Backup. Ein Backup muss versioniert,
gegen versehentliches Löschen geschützt und regelmäßig auf Wiederherstellbarkeit
getestet werden.
