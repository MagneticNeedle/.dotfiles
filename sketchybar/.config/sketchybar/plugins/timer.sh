#!/usr/bin/env bash
# 30-minute LeetCode countdown. The end time (or paused remainder) lives in a
# temp file so the timer keeps running across `sketchybar --reload`.

source "$CONFIG_DIR/theme.sh"

DURATION=1800
STATE="${TMPDIR:-/tmp}/sketchybar-timer"

now=$(date +%s)
mode=stopped
remaining=0
if [[ -f "$STATE" ]]; then
  read -r mode rest < "$STATE"
  case "$mode" in
    running) remaining=$(( rest - now )) ;;
    paused)  remaining=$rest ;;
    done)    remaining=0 ;;
    *)       mode=stopped ;;
  esac
fi
(( remaining < 0 )) && remaining=0

complete() {
  printf 'done\n' > "$STATE"
  sketchybar --set "$NAME" icon="$NF_HOURGLASS" icon.color="$PINK" \
    label="00:00" label.color="$PINK" update_freq=0
  osascript -e 'display notification "30 minutes are up." with title "LeetCode timer"' >/dev/null 2>&1 &
  afplay /System/Library/Sounds/Glass.aiff >/dev/null 2>&1 &
  exit 0
}

if [[ "${1:-}" == click ]]; then
  if [[ "$BUTTON" == right ]]; then
    rm -f "$STATE"
    mode=stopped
  else
    case "$mode" in
      running)
        (( remaining == 0 )) && complete
        printf 'paused %d\n' "$remaining" > "$STATE"
        mode=paused ;;
      paused)
        printf 'running %d\n' "$(( now + remaining ))" > "$STATE"
        mode=running ;;
      *)
        printf 'running %d\n' "$(( now + DURATION ))" > "$STATE"
        mode=running
        remaining=$DURATION ;;
    esac
  fi
elif [[ "$mode" == running ]] && (( remaining == 0 )); then
  complete
fi

case "$mode" in
  running)
    color="$WHITE"
    (( remaining <= 300 )) && color="$PINK"
    freq=1 ;;
  paused)
    color="$PINK"
    freq=0 ;;
  done)
    color="$PINK"
    freq=0
    remaining=0 ;;
  *)
    mode=stopped
    remaining=$DURATION
    color="$DIM"
    freq=0 ;;
esac

sketchybar --set "$NAME" icon="$NF_HOURGLASS" icon.color="$color" \
  label="$(printf '%02d:%02d' $(( remaining / 60 )) $(( remaining % 60 )))" \
  label.color="$color" update_freq=$freq
