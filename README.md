# approve

The page at https://approve.minordomo.es where a Minordomo operator approves, with an
approval passkey, what the houses install. The page itself builds what the passkey signs.
Before it offers to sign, it checks that what is shown is what is signed, and that the
item's hash is on lists the update server cannot write.

| Path | What it is |
|---|---|
| `site/` | The page, served as it is: no build step and no script from another origin. |
| `site/h/c.json` | `{"<core version>": "<sha256 of the wheel>"}`, appended to by minordomo-core's release. |
| `site/h/f.json` | `{fw_kind: {model: {version: "sha256:…" or "sha512:…"}}}`, appended to by minordomo-vps's CI from the vendors' indexes. |
| `site/kit/` | The panels' CSS, from `@minordomo-tech/operator-ui`. |
| `tests/vectors.json` | minordomo-core's canonical payloads, which the page must build byte for byte. |

The lists only grow: `tests/only_grow.mjs` fails a change that drops an entry or changes
its hash. Only CI writes to them, each list with a deploy key of its own.

`node --test tests/*.test.js` runs the tests.
