#!/usr/bin/env bash
set -euo pipefail

repo=$1
dir=$2
branch=$3

fail() {
    echo "$1" >&2
    exit 1
}

timeout 60 git -C "$repo" fetch --quiet origin "$branch" || fail "fetching origin/$branch"

if [ ! -e "$dir" ]; then
    timeout 60 git -C "$repo" worktree prune || fail "pruning worktrees of $repo"
    timeout 60 git -C "$repo" worktree add --quiet --detach "$dir" "origin/$branch" \
        || fail "creating vibe worktree at $dir"
fi

common() {
    timeout 60 git -C "$1" rev-parse --path-format=absolute --git-common-dir 2> /dev/null
}

top=$(timeout 60 git -C "$dir" rev-parse --show-toplevel 2> /dev/null) || top=
[ -n "$top" ] \
    && [ "$top" = "$(cd "$dir" && pwd -P)" ] \
    && [ "$(common "$dir")" = "$(common "$repo")" ] \
    && ! timeout 60 git -C "$dir" symbolic-ref --quiet HEAD > /dev/null \
    || fail "checking vibe worktree at $dir"

timeout 60 git -C "$dir" reset --quiet --hard "origin/$branch" || fail "moving vibe worktree to origin/$branch"
