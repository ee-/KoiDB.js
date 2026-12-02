# KoiDB.js offline rehearsal

- Generated: 2026-12-02T22:56:22.678Z
- Last observed result: **pending-upgrade**
- Commit: `dd5e25ebce005271542f47d389a0f27bcd5655a5`
- Package: koidb@1.0.0, `koidb-1.0.0.tgz`, SHA-256 `a153f359ff917d224fa3ecd83a28e52a8480ace0f00d15a5a386416678d7ed34`
- Browser: Chrome/158.0.8127.89 (chrome)
- Host: darwin 25.5.0 Darwin Kernel Version 25.5.0: Tue Jun  9 22:28:34 PDT 2026; root:xnu-12377.121.10~1/RELEASE_ARM64_T6050 arm64; Node v26.14.0

## Steps

| Step | Result | Duration | Detail |
| --- | --- | ---: | --- |
| pack-and-build | passed | 583 ms |  |
| owner-profile | passed | 1002 ms |  |
| support | passed | 4 ms |  |
| create | passed | 211 ms |  |
| save-1 | passed | 325 ms |  |
| save-2 | passed | 260 ms |  |
| offline-save | passed | 235 ms |  |
| backup-before-kill | passed | 129 ms |  |
| kill | passed | 800 ms |  |
| reopen-after-kill | passed | 182 ms |  |
| takeover-busy | passed | 223 ms |  |
| takeover | passed | 119 ms |  |
| backup-final | passed | 99 ms |  |
| fresh-profile | passed | 879 ms |  |
| restore-fresh | passed | 184 ms |  |
| upgrade | pending | 0 ms | Waiting for #16: pass --upgrade-profile with --upgrade-db, or --upgrade-backup, plus --upgrade-expect. |

## Acknowledged state

- Database id: `6c96298a-f560-4313-93ab-74d3bc7ec9a4`
- Version: 3
- Orders: 5 (o-1001, o-1005, o-1003, o-1002, o-1004)
- Inventory: 3 (boxes, labels, tape)
- Subscription deliveries at acknowledgement: orders 4, inventory 4

## Backups

| File | Version | Records | SHA-256 |
| --- | ---: | ---: | --- |
| backup-before-kill.json | v3 | 8 | a7c9877a6f60b9b09cbe1b5c89597abfb1a8cedacc4d258a2febe94033120c1c |
| backup-final.json | v3 | 8 | 5d9f326afd9c5f7e5d0428c12aba38a99f52dc8f12b03ae795d89cb5938fd42a |
| backup-restored.json | v3 | 8 | cbc7fb13c3403c81cd57200374055b8188fe164bf86149356e42e01476a126e1 |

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

## Upgrade slot

{
  "status": "pending",
  "issue": "#16",
  "reason": "The old-candidate upgrade fixture is not available yet. Pass --upgrade-profile with --upgrade-db, or --upgrade-backup, plus --upgrade-expect after #16 lands."
}

## Pending

- upgrade: Waiting for #16: pass --upgrade-profile with --upgrade-db, or --upgrade-backup, plus --upgrade-expect.

