# KoiDB.js offline rehearsal

- Generated: 2026-12-03T00:20:18.176Z
- Last observed result: **passed**
- Commit: `03282a3726165f818cb4384450564d541ed3f725`
- Package: koidb@1.0.0, `koidb-1.0.0.tgz`, SHA-256 `0f67cb4947f7a0f979df2cd4073baf40f18798bdd6b44fba59d1797283042425`
- Browser: Chrome/158.0.8127.89 (chrome)
- Host: darwin 25.5.0 Darwin Kernel Version 25.5.0: Tue Jun  9 22:28:34 PDT 2026; root:xnu-12377.121.10~1/RELEASE_ARM64_T6050 arm64; Node v26.14.0

## Steps

| Step | Result | Duration | Detail |
| --- | --- | ---: | --- |
| pack-and-build | passed | 1378 ms |  |
| fixture-provenance | passed | 2 ms |  |
| owner-profile | passed | 1107 ms |  |
| support | passed | 6 ms |  |
| create | passed | 231 ms |  |
| save-1 | passed | 367 ms |  |
| save-2 | passed | 265 ms |  |
| offline-save | passed | 249 ms |  |
| backup-before-kill | passed | 130 ms |  |
| kill | passed | 804 ms |  |
| reopen-after-kill | passed | 220 ms |  |
| takeover-busy | passed | 234 ms |  |
| takeover | passed | 123 ms |  |
| backup-final | passed | 114 ms |  |
| fresh-profile | passed | 974 ms |  |
| restore-fresh | passed | 203 ms |  |
| upgrade-profile | passed | 815 ms |  |
| upgrade-create-v1 | passed | 107 ms |  |
| upgrade-migrate | passed | 298 ms |  |
| upgrade-v1-refuse | passed | 329 ms |  |
| upgrade-fixture-restore | passed | 319 ms |  |
| upgrade-interrupted | passed | 2333 ms |  |

## Acknowledged state

- Database id: `22ab7470-c7c0-4c0b-8fb4-577c17e2bc14`
- Version: 3
- Orders: 5 (o-1001, o-1005, o-1003, o-1002, o-1004)
- Inventory: 3 (boxes, labels, tape)
- Subscription deliveries at acknowledgement: orders 4, inventory 4

## Backups

| File | Version | Records | SHA-256 |
| --- | ---: | ---: | --- |
| backup-before-kill.json | v3 | 8 | a21c63f65b59716f948b6b0aedf190e92375137f8c94fc7fa4797fdeda45b69c |
| backup-final.json | v3 | 8 | 1daaad5968d3c0559f78ed9cd6a267dbacda12322ef69208c4de9f17eff07f02 |
| backup-restored.json | v3 | 8 | 31b8c64ddc93e2f0c48d194126a44dd82ea35f7ffe6b5a2fa1e485bba194a514 |
| v1-source-backup.json | v2 | 5 | b0d93b4a4dc5e613036f9b3b155c049ae0e2b478a97dc0e2a2896a6b0a50a52d |
| v2-after-upgrade.json | v2 | 5 | 1709dd471b717e84219d0856f1c8b03198c3f391470fac985db77ce34e3970e7 |
| fixture-restored-export.json | v2 | 4 | c17ef0c4ec5abc85b9f1dd486b31020179ecf820e8e515a9def64a4ca5d13a97 |
| recovery-interrupted.json | v2 | 5 | 63c1f8a1309dd90d47999ecc192cf61505d65be2b64c14112c8c78c564048d2f |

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
    "dbId": "b8407557-dd75-404f-8754-4f2da99109f7",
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
    "dbId": "b8407557-dd75-404f-8754-4f2da99109f7",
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


