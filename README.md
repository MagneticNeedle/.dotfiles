# .dotfiles
Did I ever tell you the definition of insanity?

One branch (`main`), many machines. Each top-level directory is a GNU stow
package that mirrors `$HOME`; everything machine-specific lives under
`hosts/`. No per-machine branches — every machine pulls `main`.

## Setup on a machine

```sh
git clone git@github.com:MagneticNeedle/.dotfiles.git ~/dotfiles
cd ~/dotfiles
./install.sh -n         # dry run: show what would change
./install.sh            # guesses the host; or ./install.sh <host>
```

`install.sh` stows two layers into `$HOME`:

1. the shared packages listed in `hosts/<host>/shared`
2. every package directory under `hosts/<host>/` (host-specific files)

It always stows with `--no-folding`, so directories like `~/.local/bin`
stay real directories and only individual files become symlinks. That way
installers (uv, pipx, cargo) write their binaries onto the machine, not
into this repo.

## Hosts

Hosts are named `<user>-<os>`:

| host                    | machine                  | notes                        |
|-------------------------|--------------------------|------------------------------|
| `magnetic-needle-linux` | Linux desktop            | niri, waybar, full setup     |
| `magnetic-needle-mac`   | Mac, user `magnetic-needle` | no niri/waybar            |
| `dev-linux`             | Linux, user `dev`        | zsh, zellij (zj), ai and pi config in smolvm |

`install.sh` guesses the host as `$(id -un)-<mac|linux>`; pass the name
explicitly to override.

`dev-linux` also stows `newmachine` from
`hosts/dev-linux/bin/.local/bin/newmachine` into `~/.local/bin`.

## How to track things

### A config every machine shares

Put it in a shared package and list that package in each host's
`shared` file. Example: `lazygit/.config/lazygit/config.yml`.

```sh
mkdir -p foo/.config/foo
mv ~/.config/foo/config.toml foo/.config/foo/
echo foo >> hosts/magnetic-needle-mac/shared      # repeat for each host that wants it
./install.sh -n          # preview
./install.sh             # replaces the real file with a symlink
```

### A config only some OSes / machines use

Nothing special — a package is only stowed where it's listed. Linux-only
packages (`niri`, `waybar`, `mako`, `rofi`, `satty`, `systemd`, `openrgb`)
are simply absent from `hosts/magnetic-needle-mac/shared`. A future mac-only package
(e.g. `aerospace`, `karabiner`) would be listed only there.

### A config that exists everywhere but differs per machine

Pick one, in order of preference:

1. **The tool has an include mechanism — use it.** Keep the shared part in
   the shared package and the differing part in a host package:
   - *alacritty*: each host owns `alacritty.toml` (font, size, shell,
     window) and imports the shared `base.toml` from the alacritty
     package. The importing file wins on conflicts.
   - *ghostty*: same shape — each host owns `config.ghostty` and pulls in
     the shared `base.ghostty` with
     `config-file = ~/.config/ghostty/base.ghostty`.
     Note the file name: since 1.2.3 ghostty reads `config.ghostty` first and
     falls back to the legacy bare `config`, and it loads both if both exist
     (the `.ghostty` one wins). A template `config.ghostty` that ghostty
generated on first launch must be removed, or it shadows the stowed file.
   - *nvim*: shared `init.lua` ends with `pcall(require, 'host')`; a host
     package may provide `.config/nvim/lua/host.lua` (see `magnetic-needle-linux`,
     which sets 4-space indent there).
   - *zsh*: each host's `.zshrc` sets its overrides (`ZSH_THEME`, `plugins`,
     `HISTFILE`), sources the shared `~/.zsh/base.zsh` from the `zsh`
     package, then adds host-only aliases/paths after it. The macs keep
     their `.zshrc` in `hosts/<name>/zsh/`; the linux hosts are identical
     to each other, so theirs lives once in the `zsh-linux` package.
   - *zellij*: layouts have no include mechanism, so the shared `dev.kdl`
     runs `ai` — a shim in the `bin` package that execs `$AI_CLI`
     (default `pi`). A host picks its CLI by exporting `AI_CLI` in its
     host zsh files (e.g. `dev-linux` exports it in `.zshenv` to run pi
     in the project's smolvm machine via `ai-smolvm`).
   - *git*, if ever needed: `[include] path = ~/.gitconfig.local`.

2. **The file is irreconcilably different — give each host its own.**
   niri's `config.kdl` (outputs, workspaces, absolute home paths) lives in
   `hosts/<name>/niri/.config/niri/config.kdl`; the shared `niri` package
   keeps only what's identical (scripts, bin).

Host packages layer cleanly on top of shared ones because of
`--no-folding`: both can contribute files to the same directory, e.g. a host
package can drop extra scripts into `~/.local/bin` next to the shared `bin`
package's `zj`.

### pi config and per-host web-search overrides

The shared `pi` package holds the common `~/.pi/agent` config (`settings.json`,
`mcp.json`, `AGENTS.md`, `extensions/`, `skills/`). Each host owns its whole
`web-search.json` under `hosts/<host>/pi/.pi/agent/web-search.json` because its
secret source differs:

- `dev-linux`: `tinyfishApiKey` is `$TINYFISH_API_KEY`, supplied by the smolvm
  host's `tinyfish-api-key` secret credential; no crawl4ai config.
- `magnetic-needle-linux` / `magnetic-needle-mac`: desktop `!` secret commands and
  `crawl4aiBaseUrl`/`crawl4aiApiToken` (see `pi/.pi/docker/README.md`).

`newmachine` mounts the host's stowed `~/.pi/agent`, `dotfiles/pi`, and
`dotfiles/hosts/<host>/pi` read-write into the guest, then links only the
allowlisted pi config into `/root/.pi/agent`. The host's `~/.pi/agent/sessions`
is mounted at `/root/.pi/agent/sessions` so chats survive recreation; auth and
npm stay machine-local.

### Configs a tool must read in place (not stowed)

`raycast/` is not a stow package: Raycast doesn't index script commands that
are symlinks, so its scripts can't be stowed into `$HOME`. Instead, point
Raycast at the repo directory itself — Settings → Extensions → Script
Commands → Add Directories → `~/dotfiles/raycast/scripts`.

### OS differences inside a shared file

Prefer runtime detection over forking the file:

```sh
# zsh
[[ "$OSTYPE" == darwin* ]] && eval "$(/opt/homebrew/bin/brew shellenv)"
```

```lua
-- nvim
if vim.fn.has('mac') == 1 then ... end
```

Fork into a host package only when the file would become mostly branches.

## Adding a machine

1. `mkdir hosts/<user>-<os>` (e.g. `magnetic-needle-mac`) and write its
   `shared` list (start by copying the closest existing host's).
2. Add host-specific packages under `hosts/<name>/` as needed (at minimum
   `alacritty/` if it runs alacritty).
3. Run `./install.sh` on the machine — the host name is derived from the
   username and OS, so a correctly named directory is found automatically.
4. If stow complains about existing
   files, they're the machine's old real configs — move them into the
   repo (shared or host package) and rerun.

## Gotchas

- Never let an installer target a stowed bin dir symlink; `--no-folding`
  prevents the classic failure where `uv`'s 63M binary lands in the repo.
  The `.gitignore` also blocks `uv`/`uvx`/`python3*` under any
  `.local/bin` as a backstop.
- `keeb/latest.vil` is not a stow package — it's the Vial keyboard layout,
  loaded manually.
- After changing files here, `./install.sh` is idempotent (`--restow`);
  rerun it whenever files are added or moved.
