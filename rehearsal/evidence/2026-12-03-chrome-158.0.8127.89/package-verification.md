# Package verification

- Generated: 2026-12-02T22:50:59.788Z
- Commit: `8fcfc560e78406b05fcfeacd2aa394844e24b6d2`
- Result: **pass**
- Tarball: `koidb-1.0.0.tgz`, 42484 B, SHA-256 `f5fb770678024f7bd8ef1eba10315b1cde56dc58c8dea43582fd968d3c8efbf3`

## Checks

| Check | Result | Detail |
| --- | --- | --- |
| pack | pass | koidb-1.0.0.tgz 42484 B, SHA-256 f5fb770678024f7bd8ef1eba10315b1cde56dc58c8dea43582fd968d3c8efbf3 |
| install | pass | installed the packed tarball into a clean consumer |
| identity-and-license | pass | koidb@1.0.0 MIT license present |
| zero-runtime-dependencies | pass | dependencies {} and no peer dependencies |
| engines | pass | node >=18 |
| exports-and-declarations | pass | core and koidb/offline expose runtime and declarations |
| dist-isolation | pass | 20 JavaScript files use only relative imports and no Node/eval |
| documents | pass | security, changelog, migration, and support documents are packaged |
| node-consumer | pass | Node ESM imported koidb and koidb/offline from the tarball |
| declarations | pass | TypeScript resolved core and offline declarations from the tarball |
| browser-consumer | pass | Chromium imported both entries and ran 5 checks ({"ok":true,"checks":5,"indexedDB":true,"locks":true,"persistApi":true,"strictDurability":true}) |
| core-size | pass | 4632 B of 10240 B (minified 14659 B) |
| optional-size | pass | 10273 B (minified 34906 B), reported without a budget |

## Sizes

| Entry | Minified B | Gzip B | Budget B | Within budget |
| --- | ---: | ---: | ---: | --- |
| koidb | 14659 | 4632 | 10240 | yes |
| koidb/offline | 34906 | 10273 | — | not budgeted |


