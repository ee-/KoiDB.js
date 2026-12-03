# Package verification

- Generated: 2026-12-03T00:49:13.315Z
- Commit: `7e26845ab202a5d55a29cc168e148c72dface459`
- Result: **pass**
- Tarball: `koidb-1.0.0.tgz`, 50277 B, SHA-256 `caf54ede6aa821f99269b4df67dfb91c202b6d6e1a1afbf977a2096956abfa6b`

## Checks

| Check | Result | Detail |
| --- | --- | --- |
| pack | pass | koidb-1.0.0.tgz 50277 B, SHA-256 caf54ede6aa821f99269b4df67dfb91c202b6d6e1a1afbf977a2096956abfa6b |
| install | pass | installed the packed tarball into a clean consumer |
| identity-and-license | pass | koidb@1.0.0 MIT license present |
| zero-runtime-dependencies | pass | dependencies {} and no peer dependencies |
| engines | pass | node >=20 |
| node-18-rejected | pass | a manifest declaring node >=18 is rejected |
| exports-and-declarations | pass | core and koidb/offline expose runtime and declarations |
| dist-isolation | pass | 24 JavaScript files use only relative imports and no Node/eval |
| documents | pass | security, changelog, migration, and support documents are packaged |
| node-consumer | pass | Node ESM imported koidb and koidb/offline from the tarball |
| declarations | pass | TypeScript resolved core and offline declarations from the tarball |
| browser-consumer | pass | Chromium imported both entries and ran 5 checks ({"ok":true,"checks":5,"indexedDB":true,"locks":true,"persistApi":true,"strictDurability":true}) |
| core-size | pass | 5319 B of 10240 B (minified 16767 B) |
| optional-size | pass | 12220 B (minified 42080 B), reported without a budget |

## Sizes

| Entry | Minified B | Gzip B | Budget B | Within budget |
| --- | ---: | ---: | ---: | --- |
| koidb | 16767 | 5319 | 10240 | yes |
| koidb/offline | 42080 | 12220 | — | not budgeted |
