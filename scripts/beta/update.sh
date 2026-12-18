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
    git -C "$repo" worktree add --quiet --detach "$dir" "origin/$branch" || fail "creating beta worktree at $dir"
fi

git -C "$dir" reset --quiet --hard "origin/$branch" || fail "moving beta worktree to origin/$branch"
