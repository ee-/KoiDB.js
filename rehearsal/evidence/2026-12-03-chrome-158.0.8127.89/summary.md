# KoiDB.js offline rehearsal

- Generated: 2026-12-02T22:51:06.542Z
- Last observed result: **pending-upgrade**
- Commit: `8fcfc560e78406b05fcfeacd2aa394844e24b6d2`
- Package: koidb@1.0.0, `koidb-1.0.0.tgz`, SHA-256 `f5fb770678024f7bd8ef1eba10315b1cde56dc58c8dea43582fd968d3c8efbf3`
- Browser: Chrome/158.0.8127.89 (chrome)
- Host: darwin 25.5.0 Darwin Kernel Version 25.5.0: Tue Jun  9 22:28:34 PDT 2026; root:xnu-12377.121.10~1/RELEASE_ARM64_T6050 arm64; Node v26.14.0

## Steps

| Step | Result | Duration | Detail |
| --- | --- | ---: | --- |
| pack-and-build | passed | 605 ms |  |
| owner-profile | passed | 1120 ms |  |
| support | passed | 4 ms |  |
| create | passed | 196 ms |  |
| save-1 | passed | 299 ms |  |
| save-2 | passed | 265 ms |  |
| offline-save | passed | 237 ms |  |
| backup-before-kill | passed | 128 ms |  |
| kill | passed | 800 ms |  |
| reopen-after-kill | passed | 175 ms |  |
| takeover-busy | passed | 204 ms |  |
| takeover | passed | 110 ms |  |
| backup-final | passed | 118 ms |  |
| fresh-profile | passed | 1050 ms |  |
| restore-fresh | passed | 188 ms |  |
| upgrade | pending | 0 ms | Waiting for #16: pass --upgrade-profile with --upgrade-db, or --upgrade-backup, plus --upgrade-expect. |

## Acknowledged state

- Database id: `e7098eba-74b4-4d5b-adfd-9db60fec14a8`
- Version: 3
- Orders: 5 (o-1001, o-1005, o-1003, o-1002, o-1004)
- Inventory: 3 (boxes, labels, tape)
- Subscription deliveries at acknowledgement: orders 4, inventory 4

## Backups

| File | Version | Records | SHA-256 |
| --- | ---: | ---: | --- |
| backup-before-kill.json | v3 | 8 | 4f416fc777f9aeef48fb3565c82d7456dc73276c13b87d85dbd497f45b9f289a |
| backup-final.json | v3 | 8 | 84c29ebccff31a03d09a4fcc0d69dd392154058a786b26c6194fb2d8834b0e58 |
| backup-restored.json | v3 | 8 | 1793c1df47c637c1ef02f0aae6014fe909ff212280d449b1e1743b28b3fbaf0b |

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

