#!/usr/bin/env bash
set -uo pipefail

pid=$1
dir=$2
max=$3
poll=$4
stop=$(cat "$(dirname "$0")/stop.sh")
nap=""

trap 'kill "$nap" 2>/dev/null; exit 0' TERM

reason() {
    if [[ ! -e .git ]]; then
        echo 'the worktree is gone'
        return
    fi
    case $(timeout 30 gh pr view --json state --jq .state 2>/dev/null) in
        MERGED) echo 'the PR is merged'; return ;;
        CLOSED) echo 'the PR is closed'; return ;;
    esac
    if ((SECONDS >= max)); then
        echo "it hit the try_max limit of $max seconds"
    fi
}

tree() {
    local child
    for child in $(pgrep -P "$1"); do
        [[ $child == "$$" ]] || tree "$child"
    done
    echo "$1"
}

while :; do
    sleep "$poll" &
    nap=$!
    wait "$nap"
    kill -0 "$pid" 2>/dev/null || exit 0
    why=$(reason)
    [[ -n $why ]] && break
done

trap - TERM
echo "make: ending make try: $why" >&2
: 2>/dev/null >"$dir/expired"
bash -c "$stop" stop "$dir" || true
tree "$pid" | grep -vx "$pid" | xargs -r kill -TERM 2>/dev/null
