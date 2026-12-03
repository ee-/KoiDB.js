# KoiDB.js offline rehearsal

- Generated: 2026-12-03T00:22:13.164Z
- Last observed result: **passed**
- Commit: `94a0c8eddb97fd0ebcd493ec4b56d2d339962734`
- Package: koidb@1.0.0, `koidb-1.0.0.tgz`, SHA-256 `b1a1c36d6aa906318cb27fbcfba10973c631a349f2a46f12946d157774ebbbe7`
- Browser: Chrome/158.0.8127.89 (chrome)
- Host: darwin 25.5.0 Darwin Kernel Version 25.5.0: Tue Jun  9 22:28:34 PDT 2026; root:xnu-12377.121.10~1/RELEASE_ARM64_T6050 arm64; Node v26.14.0

## Steps

| Step | Result | Duration | Detail |
| --- | --- | ---: | --- |
| pack-and-build | passed | 653 ms |  |
| fixture-provenance | passed | 1 ms |  |
| owner-profile | passed | 947 ms |  |
| support | passed | 4 ms |  |
| create | passed | 202 ms |  |
| save-1 | passed | 325 ms |  |
| save-2 | passed | 267 ms |  |
| offline-save | passed | 227 ms |  |
| backup-before-kill | passed | 112 ms |  |
| kill | passed | 787 ms |  |
| reopen-after-kill | passed | 199 ms |  |
| takeover-busy | passed | 218 ms |  |
| takeover | passed | 127 ms |  |
| backup-final | passed | 98 ms |  |
| fresh-profile | passed | 803 ms |  |
| restore-fresh | passed | 172 ms |  |
| upgrade-profile | passed | 625 ms |  |
| upgrade-create-v1 | passed | 83 ms |  |
| upgrade-migrate | passed | 268 ms |  |
| upgrade-v1-refuse | passed | 297 ms |  |
| upgrade-fixture-restore | passed | 281 ms |  |
| upgrade-interrupted | passed | 2250 ms |  |

## Acknowledged state

- Database id: `e1832d2b-ce8e-4703-a9e2-8d644196ab96`
- Version: 3
- Orders: 5 (o-1001, o-1005, o-1003, o-1002, o-1004)
- Inventory: 3 (boxes, labels, tape)
- Subscription deliveries at acknowledgement: orders 4, inventory 4

## Backups

| File | Version | Records | SHA-256 |
| --- | ---: | ---: | --- |
| backup-before-kill.json | v3 | 8 | e1c20c41399f1972cc968fa357160c81a6115cfcc548f3a9c709b2a822edfe1a |
| backup-final.json | v3 | 8 | 3e2705392fefc9015254a39ec51dda9001a0f9fe8af5460f9261f249b4864f6e |
| backup-restored.json | v3 | 8 | b655fdce24774a04778b71d284b064bb338ddeb23c443ad36c2c3370339a76b7 |
| v1-source-backup.json | v2 | 5 | eb4fc7bfa67e63dfa2353ad56a820d7998f1149e040ebac4ced0f56a5b9f5d19 |
| v2-after-upgrade.json | v2 | 5 | 51f3d6c21d07fbdccb0e17e51f0e62bbe23c865fc898c6b3902187bc6cde5252 |
| fixture-restored-export.json | v2 | 4 | a5996ab3e6ec1c70cf3681c143a4cacd53cdd4d7303900bd2c35872296aceb10 |
| recovery-interrupted.json | v2 | 5 | c8e661813053c8039ee7719ba9ff1bef6eee249ae33ac2fd06321ed4239ba019 |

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
    "dbId": "353f462c-a400-41f3-9775-9f68c5d43b1e",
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
    "dbId": "353f462c-a400-41f3-9775-9f68c5d43b1e",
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


