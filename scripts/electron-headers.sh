set -eu

version=$(node -p "require('electron/package.json').version")
url=https://www.electronjs.org/headers/v$version
file=node-v$version-headers.tar.gz
dir=$PWD/node_modules/.cache/electron-headers/$version

if [ ! -f "$dir/include/node/node.h" ]; then
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    curl --fail --silent --show-error --location --max-time 120 --output "$tmp/$file" "$url/$file"
    curl --fail --silent --show-error --location --max-time 120 --output "$tmp/SHASUMS256.txt" "$url/SHASUMS256.txt"
    want=$(awk -v name="$file" '$2 == name { print $1 }' "$tmp/SHASUMS256.txt")
    got=$(sha256sum "$tmp/$file" | cut -d ' ' -f 1)
    if [ -z "$want" ] || [ "$want" != "$got" ]; then
        echo "checking electron headers: checksum mismatch for $file" >&2
        exit 1
    fi
    mkdir -p "$tmp/headers"
    tar --extract --gzip --strip-components=1 --directory "$tmp/headers" --file "$tmp/$file"
    rm -rf "$dir"
    mkdir -p "$(dirname "$dir")"
    mv "$tmp/headers" "$dir"
fi

echo "$dir"
