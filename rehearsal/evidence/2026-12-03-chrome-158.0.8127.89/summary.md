# KoiDB.js offline rehearsal

- Generated: 2026-12-03T00:49:23.474Z
- Last observed result: **passed**
- Commit: `7e26845ab202a5d55a29cc168e148c72dface459`
- Package: koidb@1.0.0, `koidb-1.0.0.tgz`, SHA-256 `caf54ede6aa821f99269b4df67dfb91c202b6d6e1a1afbf977a2096956abfa6b`
- Browser: Chrome/158.0.8127.89 (chrome)
- Host: darwin 25.5.0 Darwin Kernel Version 25.5.0: Tue Jun  9 22:28:34 PDT 2026; root:xnu-12377.121.10~1/RELEASE_ARM64_T6050 arm64; Node v26.14.0

## Steps

| Step | Result | Duration | Detail |
| --- | --- | ---: | --- |
| pack-and-build | passed | 595 ms |  |
| fixture-provenance | passed | 1 ms |  |
| owner-profile | passed | 967 ms |  |
| support | passed | 5 ms |  |
| create | passed | 191 ms |  |
| save-1 | passed | 302 ms |  |
| save-2 | passed | 256 ms |  |
| offline-save | passed | 224 ms |  |
| backup-before-kill | passed | 99 ms |  |
| kill | passed | 792 ms |  |
| reopen-after-kill | passed | 200 ms |  |
| takeover-busy | passed | 220 ms |  |
| takeover | passed | 125 ms |  |
| backup-final | passed | 112 ms |  |
| fresh-profile | passed | 872 ms |  |
| restore-fresh | passed | 253 ms |  |
| upgrade-profile | passed | 622 ms |  |
| upgrade-create-v1 | passed | 100 ms |  |
| upgrade-migrate | passed | 257 ms |  |
| upgrade-v1-refuse | passed | 262 ms |  |
| upgrade-fixture-restore | passed | 281 ms |  |
| upgrade-interrupted | passed | 2217 ms |  |

## Acknowledged state

- Database id: `ff1f2f7b-b3e6-4835-9f28-10ff673a9f03`
- Version: 3
- Orders: 5 (o-1001, o-1005, o-1003, o-1002, o-1004)
- Inventory: 3 (boxes, labels, tape)
- Subscription deliveries at acknowledgement: orders 4, inventory 4

## Backups

| File | Version | Records | SHA-256 |
| --- | ---: | ---: | --- |
| backup-before-kill.json | v3 | 8 | 7f48212fa3ecbca39b37e55ecd946db19d5b4968543dd75346a61c9d651a48a1 |
| backup-final.json | v3 | 8 | ec1a3f2aa414a636372f1af862c5aa14124f00f605bfa6ba0b9a663c98767e29 |
| backup-restored.json | v3 | 8 | aaa702b00862528d46a4d64b71dfead00d42ec5a17d2d687a1886b97bc41c819 |
| v1-source-backup.json | v2 | 5 | 30b5a852b43b21b92a94f461e13e7176ccf3e55277a62630929f9b66c61169d4 |
| v2-after-upgrade.json | v2 | 5 | d1aadd3b78d74d88c4fe38119071c364ed3984ed03063870215989e5b70fe16b |
| fixture-restored-export.json | v2 | 4 | 7819e21c262daf9244ef8eec1bc6bd27d53df98d438f1f67cedb175de25f14eb |
| recovery-interrupted.json | v2 | 5 | c1969b38ed372c52cf317e86c7cc61ab38af81e5a90db85212087a9996c09909 |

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
    "dbId": "5de6219f-77a7-4a8e-aed0-47cf1efd10ec",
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
    "dbId": "5de6219f-77a7-4a8e-aed0-47cf1efd10ec",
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
