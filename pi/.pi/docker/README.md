# pi / docker

Local services for the pi coding agent. Stowed to `~/.pi/docker`.

| Service | Port | Used by |
| --- | --- | --- |
| `crawl4ai` | 127.0.0.1:11235 | `pi-web-access` `fetch_content` fallback (`crawl4aiBaseUrl`) — renders JS pages when the curl path can't extract |

## Setup

Nothing here is in this repo — create both files per machine:

```sh
mkdir -p ~/.config/pi/secrets && chmod 700 ~/.config/pi/secrets
openssl rand -hex 32 > ~/.config/pi/secrets/crawl4ai.token   # must match the running container
printf '%s\n' 'YOUR_TINYFISH_KEY' > ~/.config/pi/secrets/tinyfish.key
chmod 600 ~/.config/pi/secrets/*
```

`~/.pi/agent/web-search.json` resolves them with `!` sources, so no secret is ever
tracked:

```json
"tinyfishApiKey":   "!/bin/cat \"$HOME/.config/pi/secrets/tinyfish.key\"",
"crawl4aiApiToken": "!/bin/cat \"$HOME/.config/pi/secrets/crawl4ai.token\""
```

## Per-machine prerequisites (not in this repo)

- `docker` with a running daemon (colima on mac, docker on linux).
- `curl-impersonate` on `PATH` as `curl_chrome146` — `web-search.json` sets
  `fetchContent.curl`, and a missing binary makes **every** `fetch_content` fail closed.
  mac: `brew install curl-impersonate`; linux: release tarball `bin/` into `~/.local/bin`.

## Run

Use `up.sh`, not `docker compose` directly — it injects the token from the secrets dir.

```sh
./up.sh up -d
./up.sh logs -f crawl4ai
./up.sh down
curl -s localhost:11235/health
```

Override the secrets dir with `PI_SECRETS_DIR` if needed.

## Adding a service

Append to `compose.yaml`, read its credential in `up.sh` the same way, and add the
matching config key in `~/.pi/agent/web-search.json`. Keep credentials out of both
tracked files.
