# Changelog

## 1.0.0-rc.2 (candidate)

- Offline database format v2: per-record SHA-256 integrity over validated rows.
- Automatic v1 (rc.1) to v2 upgrade with a retained v1 recovery backup and
  strict atomic rewrite; downgrade is refused as `format_too_new`.
- Backup format v2 with per-record checksums and `database.formatVersion`;
  legacy v1 backups are validated and restored as v2.
- New `readMigrationRecovery` / `clearMigrationRecovery` APIs and frozen
  `FORMAT_VERSION`, `LEGACY_FORMAT_VERSION`, `BACKUP_FORMAT_VERSION`, and
  `OFFLINE_ERROR_CODES` exports.
- Real rc.1 fixture and browser upgrade/recovery suite covering interruption,
  quota, cleanup, backup restore, and real v1 client downgrade refusal.
- Migration and backup recovery documented in `MIGRATION.md` and ADR 0002/0003.

## 1.0.0-rc.1 (candidate)

- Strict durable offline commits, typed errors, exclusive Web Locks, portable
  backups, committed-visible subscriptions, backup restore, and fault-path
  evidence. This is the frozen older-candidate input used by the upgrade suite.
