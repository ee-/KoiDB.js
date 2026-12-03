# KoiDB.js offline rehearsal

- Generated: 2026-12-03T00:29:05.108Z
- Last observed result: **passed**
- Commit: `e0bc3d5dcc9f412da57734f0201f11deef0cd4c9`
- Package: koidb@1.0.0, `koidb-1.0.0.tgz`, SHA-256 `caf54ede6aa821f99269b4df67dfb91c202b6d6e1a1afbf977a2096956abfa6b`
- Browser: Chrome/158.0.8127.89 (chrome)
- Host: darwin 25.5.0 Darwin Kernel Version 25.5.0: Tue Jun  9 22:28:34 PDT 2026; root:xnu-12377.121.10~1/RELEASE_ARM64_T6050 arm64; Node v26.14.0

## Steps

| Step | Result | Duration | Detail |
| --- | --- | ---: | --- |
| pack-and-build | passed | 617 ms |  |
| fixture-provenance | passed | 1 ms |  |
| owner-profile | passed | 904 ms |  |
| support | passed | 3 ms |  |
| create | passed | 207 ms |  |
| save-1 | passed | 356 ms |  |
| save-2 | passed | 255 ms |  |
| offline-save | passed | 223 ms |  |
| backup-before-kill | passed | 114 ms |  |
| kill | passed | 788 ms |  |
| reopen-after-kill | passed | 194 ms |  |
| takeover-busy | passed | 221 ms |  |
| takeover | passed | 177 ms |  |
| backup-final | passed | 101 ms |  |
| fresh-profile | passed | 843 ms |  |
| restore-fresh | passed | 203 ms |  |
| upgrade-profile | passed | 611 ms |  |
| upgrade-create-v1 | passed | 86 ms |  |
| upgrade-migrate | passed | 268 ms |  |
| upgrade-v1-refuse | passed | 269 ms |  |
| upgrade-fixture-restore | passed | 281 ms |  |
| upgrade-interrupted | passed | 2231 ms |  |

## Acknowledged state

- Database id: `f4b26ce8-97c5-48e6-8fbd-d4177fb7bc89`
- Version: 3
- Orders: 5 (o-1001, o-1005, o-1003, o-1002, o-1004)
- Inventory: 3 (boxes, labels, tape)
- Subscription deliveries at acknowledgement: orders 4, inventory 4

## Backups

| File | Version | Records | SHA-256 |
| --- | ---: | ---: | --- |
| backup-before-kill.json | v3 | 8 | b5df26ae6c04e4a32fcc950901397d3389f6f5b333d3027eb1c975b697c8355e |
| backup-final.json | v3 | 8 | 51d0fa910903b331de1cc9b95767178ef91a66e3d956529ef4f49c109544abed |
| backup-restored.json | v3 | 8 | 07e5e8fe7b61c97d1afd959d8b5ffe68248746864a59933b8f0fd0a1bf66f127 |
| v1-source-backup.json | v2 | 5 | 622d30b063d0ceaadea6577a404eda10ca4f318ebb0dff0e7df2f927dba0ea53 |
| v2-after-upgrade.json | v2 | 5 | 44788a5657a56f55c962ccf8a8f7037414dd19cc8395380a09cf0bc784ed8ca4 |
| fixture-restored-export.json | v2 | 4 | 6e3936047516d211043e62fb625dbc914b43c17127d4ff24f110c2e2bcbeedfe |
| recovery-interrupted.json | v2 | 5 | aed342faeb066360466470291ec8cc269e09cd12cf70fb4f5d7b774906e4cb29 |

## Screenshots

- [01-created.png](screenshots/01-created.png)
- [02-offline-saved.png](screenshots/02-offline-saved.png)
- [03-exported-before-kill.png](screenshots/03-exported-before-kill.png)
- [04-reopened-after-kill.png](screenshots/04-reopened-after-kill.png)
- [05-second-tab-busy.png](screenshots/05-second-tab-busy.png)
- [06-takeover.png](screenshots/06-takeover.png)
- [07-final-backup.png](screenshots/07-final-backup.png)
- [08-fresh-profile-missing.png](screenshots/08-fresh-profile-missing.png)
- [09-restored-fresh-profile.png](screenshots/09-restored-fresh-profile.png)
- [10-upgrade-migrated.png](screenshots/10-upgrade-migrated.png)
- [11-v1-refuses-v2.png](screenshots/11-v1-refuses-v2.png)
- [12-fixture-restored.png](screenshots/12-fixture-restored.png)
- [13-interrupted-recovery.png](screenshots/13-interrupted-recovery.png)
- [14-interrupted-retry.png](screenshots/14-interrupted-retry.png)

## Upgrade and migration

{
  "status": "passed",
  "v1": {
    "dbId": "4f8bd2fa-d148-43d1-932e-aacd2ae926b9",
    "version": 2,
    "formatVersion": 1,
    "sequences": {
      "orders": 3,
      "inventory": 2
    },
    "records": 5,
    "backup": "backups/v1-source-backup.json"
  },
  "migrated": {
    "dbId": "4f8bd2fa-d148-43d1-932e-aacd2ae926b9",
    "formatVersion": 2,
    "version": 2,
    "sequences": {
      "orders": 3,
      "inventory": 2
    },
    "records": 5,
    "backup": "backups/v2-after-upgrade.json",
    "recoveryCleared": true
  },
  "downgrade": {
    "database": "format_too_new",
    "databaseError": "OfflineFormatTooNewError",
    "backup": "format_too_new",
    "backupError": "OfflineFormatTooNewError"
  },
  "fixture": {
    "dbId": "a206a136-6d6f-40c4-923d-d0b2de5bc299",
    "version": 2,
    "sequences": {
      "orders": 3,
      "stock": 1
    },
    "records": 4,
    "backup": "backups/fixture-restored-export.json"
  },
  "interrupted": {
    "boundary": "before-meta-put",
    "recoveryFormatVersion": 1,
    "recoveryBackup": "backups/recovery-interrupted.json",
    "recoveredVersion": 2,
    "retryVersion": 2,
    "recoveryCleared": true
  }
}


