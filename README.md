# ActivityWatch Slop Edition

> [!WARNING]
> **Experimental. Expect breakage.** This is not ActivityWatch. It is a
> playground where features land without review, often written with AI
> agents, and may be broken, half-finished or removed at any time. There are no
> releases, no support and no migration promises. If you want to track your
> time, use [ActivityWatch](https://activitywatch.net)
> ([ActivityWatch/activitywatch](https://github.com/ActivityWatch/activitywatch),
> the main repo and release bundle).
>
> It is built to stay out of the way of a normal install: its own profile
> (`slop`), its own port (5688), its own data and config directories, its own
> app identity, and no auto-updater. It never writes to your ActivityWatch
> data. `scripts/mirror-prod.py` can copy your data *into* slop, read-only on
> the ActivityWatch side.

A fast and loose fork of [ActivityWatch](https://github.com/ActivityWatch/activitywatch)
for experimenting quickly. Where upstream uses git submodules, the
modules are merged in as plain directories (git subtrees with full history), so
one commit can change the server, the webui and the app together.

**This is not a product.** It is where features get tried before they deserve
review. The good ones are extracted, cleaned up and sent upstream as normal,
properly reviewed PRs.

## Rules

1. **Commit to master.** No PRs needed. CI has to stay green on build plus
   smoke test, and that is the only gate.
2. **Isolation is the guardrail.** Slop is its own edition: profile `slop`,
   port **5688** (not 5699: aw-tauri builds from 2024-04 to 2025-05 defaulted to it
   and wrote it into their config), data and config in `activitywatch-slop/` dirs, bundle id
   `net.activitywatch.tauri-slop`, its own login-item name. It must never
   write to a standard install's data. Don't loosen this.
3. **Privacy rule.** Anything that sends activity data (titles, URLs, app
   names) off the machine must be explicit opt-in config, never on by default.
   Local models are the default for AI features.
4. **Tag experiment commits** `exp(<name>): ...` so an experiment can be found
   and extracted later with `git log --grep 'exp(<name>)'`.
5. **No updater channel yet.** The Tauri updater is hard-disabled. Before slop
   builds are distributed, give slop its own endpoint and signing keypair. It
   must never consume the standard `latest.json`.
   Code-signing and updater secrets, when they arrive, live only in a GitHub
   Environment that is limited to release tags and needs a maintainer's
   approval, never as plain repo secrets: anyone who can push to master can
   read plain repo secrets from a workflow.

## Layout

| Dir | Upstream | Notes |
|---|---|---|
| `aw-server-rust/` | ActivityWatch/aw-server-rust | default port 5688, fallback profile `slop` |
| `aw-webui/` | ActivityWatch/aw-webui | single copy; `aw-server-rust/aw-webui` and `aw-tauri/aw-webui` are symlinks to it |
| `aw-webui/media/` | ActivityWatch/media | |
| `aw-tauri/` | ActivityWatch/aw-tauri | uses `aw-server` / `aw-datastore` as **path** deps |

The Python stack (aw-core, aw-server, aw-qt, aw-client) and the watchers are
deliberately left out. Add a module (`git subtree add`) when an experiment
needs it.

## Running

```sh
make build      # webui + aw-tauri (debug)
make run        # starts the slop app/server on :5688 (profile slop)
make mirror     # one-way copy of prod (:5600) data into slop, incremental
```

Slop runs in **mirror mode**: no watchers and no login item by default. Its data
comes from `scripts/mirror-prod.py`, which only ever issues GET requests against
prod, and which refuses to write unless the target reports `profile=slop`.
Re-run it (or put it on a timer) to keep slop current.

## Pulling upstream

```sh
make pull-upstream   # git subtree pull for every module
```

This only works while slop hasn't diverged too far. When conflicts start costing
more than the fixes are worth, stop pulling. That is expected.

## Extracting to upstream

Pick an experiment you kept using, collect its commits
(`git log --grep 'exp(<name>)' -- <module>/`), and port the diff into the
upstream repo as a normal PR. That is where it gets real review, tests and
cleanup. Slop code is a working prototype, not a patch that is ready to merge.

See [EXPERIMENTS.md](EXPERIMENTS.md) for the backlog.
