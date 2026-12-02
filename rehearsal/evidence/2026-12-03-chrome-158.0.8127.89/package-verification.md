# Package verification

- Generated: 2026-12-02T22:56:16.353Z
- Commit: `dd5e25ebce005271542f47d389a0f27bcd5655a5`
- Result: **pass**
- Tarball: `koidb-1.0.0.tgz`, 42488 B, SHA-256 `a153f359ff917d224fa3ecd83a28e52a8480ace0f00d15a5a386416678d7ed34`

## Checks

| Check | Result | Detail |
| --- | --- | --- |
| pack | pass | koidb-1.0.0.tgz 42488 B, SHA-256 a153f359ff917d224fa3ecd83a28e52a8480ace0f00d15a5a386416678d7ed34 |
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


