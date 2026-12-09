# approve

The page at https://approve.minordomo.es where a Minordomo operator approves, with an
approval passkey, what the houses install. The page itself builds what the passkey signs.
Before it offers to sign, it checks that what is shown is what is signed, and that the
item's hash is on lists the update server cannot write. A router's jump to a new OpenWrt
branch names no hash, since OpenWrt signs its own build: its version must be on OpenWrt's
own list of releases, `https://downloads.openwrt.org/.versions.json`. A house's retirement names
the hash of its hub token, which nothing outside the update server holds: the page checks
only that it names the house it says, and the house checks the hash against its own token.
Its `retired_at` must be from the last day by the browser's clock, so an old one is not
approved again.

| Where | What it is |
|---|---|
| `site/` | The page, served as it is: no build step and no script from another origin. |
| branch `lists`, `h/c.json` | `{"<core version>": "<sha256 of the wheel>"}`, appended to by minordomo-core's release. Served at `/h/c.json`. |
| branch `lists`, `h/f.json` | `{fw_kind: {model: {version: "sha256:…" or "sha512:…"}}}`, appended to by minordomo-vps's CI from the vendors' indexes. Served at `/h/f.json`. |
| `writers` | The two writers' deploy keys, which sign their commits on `lists`. |
| `site/kit/` | The panels' CSS, from `@minordomo-tech/operator-ui`. |
| `tests/vectors.json` | minordomo-core's canonical payloads, which the page must build byte for byte. |

`main` takes nothing but a PR with its check green, from anyone, so a writer's key never
changes the page, and Pages deploys only from `main`. Neither branch can be deleted or force-pushed, by
anyone. Before every deploy, `tests/verify_lists.mjs` walks `lists` from its first commit:
each commit changes one list, only adds to it, and is signed with that list's writer's
deploy key (`git commit -S` with `gpg.format ssh`), so one writer cannot write the other's
list. Pages publishes the commit it verified.

`node --test tests/*.test.js` runs the tests.
