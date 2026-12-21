#!/usr/bin/env bash
set -euo pipefail

dir=$1
sessions="--settings $dir/"

tmux -S "$dir/tmux-$(id -u)/maple" kill-server 2>/dev/null || true
pkill -f -- "$sessions" || true

for _ in {1..20}; do
    pgrep -f -- "$sessions" >/dev/null || exit 0
    sleep 0.25
done

echo 'make: stopping sessions: these are still running' >&2
pgrep -af -- "$sessions" >&2
exit 1
