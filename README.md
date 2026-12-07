# lists

The hash lists approve.minordomo.es checks before it offers to sign, which only CI writes:

- `h/c.json`: `{"<core version>": "<sha256 of the wheel>"}`, from minordomo-core's release.
- `h/f.json`: `{fw_kind: {model: {version: "sha256:…" or "sha512:…"}}}`, from minordomo-vps's firmware workflow.

Each commit after the first changes one list, only adds to it, and is signed by its writer's deploy key. main's Pages workflow checks all of it (`tests/verify_lists.mjs`) before it publishes.
