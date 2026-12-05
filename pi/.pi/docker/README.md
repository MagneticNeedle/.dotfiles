# pi / docker

Local services for the pi coding agent. Stowed to `~/.pi/docker`.

| Service | Port | Used by |
| --- | --- | --- |
| `crawl4ai` | 127.0.0.1:11235 | `pi-web-access` `fetch_content` fallback (`crawl4aiBaseUrl`) — renders JS pages when the curl path can't extract |

## Setup

Token lives outside the repo, in the same dir pi reads it from:

```sh
mkdir -p ~/.config/pi/secrets
openssl rand -hex 32 > ~/.config/pi/secrets/crawl4ai.token
chmod 600 ~/.config/pi/secrets/crawl4ai.token
```

`~/.pi/agent/web-search.json` resolves that file with
`"crawl4aiApiToken": "!/bin/cat \"$HOME/.config/pi/secrets/crawl4ai.token\""`.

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
