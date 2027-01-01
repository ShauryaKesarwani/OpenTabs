#!/bin/sh
# Installs or updates OpenTabs for Chrome, Edge, Brave and other Chromium browsers on macOS and Linux.
# Run the same command again to update. Set OPENTABS_DIR to use another folder.
set -eu

fail() { echo "$1" >&2; exit 1; }
version_of() {
  [ -f "$1/manifest.json" ] || return 0
  tr -d '\n' < "$1/manifest.json" | grep -Eq '"name" *: *"OpenTabs"' || return 0
  tr -d '\n' < "$1/manifest.json" | sed -nE 's/.*"version" *: *"([0-9.]+)".*/\1/p'
}
filled() { [ -d "$1" ] && [ -n "$(ls -A "$1")" ]; }

main() {
  command -v curl >/dev/null || fail 'Install curl, then run this again.'
  command -v unzip >/dev/null || fail 'Install unzip, then run this again.'
  source=${OPENTABS_ZIP_URL:-https://github.com/ShauryaKesarwani/OpenTabs/releases/latest/download/opentabs-chrome.zip}
  folder=${OPENTABS_DIR:-$HOME/OpenTabs-extension}
  folder=${folder%/}
  work=$folder.new
  backup=$folder.old

  # An interrupted update leaves the previous version in the backup.
  if [ ! -e "$folder" ] && [ -n "$(version_of "$backup")" ]; then mv "$backup" "$folder"; fi
  current=$(version_of "$folder")
  if [ -z "$current" ] && { filled "$folder" || [ -f "$folder" ]; }; then
    fail "$folder already holds other files. Set OPENTABS_DIR to another folder and run this again."
  fi
  for path in "$work" "$backup"; do
    [ -e "$path" ] || continue
    if [ -z "$(version_of "$path")" ] && { filled "$path" || [ -f "$path" ]; }; then fail "Move or delete $path, then run this again."; fi
    rm -rf "$path"
  done

  echo 'Downloading OpenTabs...'
  zip=$(mktemp)
  trap 'rm -rf "$zip" "$work"' EXIT
  curl -fsSL "$source" -o "$zip" || fail 'The download failed. Nothing was changed.'
  mkdir -p "$work"
  unzip -q "$zip" -d "$work" || fail 'The download is damaged. Nothing was changed.'
  latest=$(version_of "$work")
  [ -n "$latest" ] || fail 'The download is not an OpenTabs build. Nothing was changed.'
  if [ -e "$folder" ]; then mv "$folder" "$backup"; fi
  if ! mv "$work" "$folder"; then
    if [ -e "$backup" ]; then mv "$backup" "$folder"; fi
    fail 'Could not replace the files. The previous version is still in place.'
  fi
  rm -rf "$backup"

  echo
  if [ "$current" = "$latest" ]; then echo "OpenTabs $latest is already the latest version."
  elif [ -n "$current" ]; then
    echo "Updated OpenTabs from $current to $latest."
    echo 'Open chrome://extensions (edge://extensions in Edge) and click the reload arrow on OpenTabs.'
  else
    cat <<TEXT
Downloaded OpenTabs $latest to $folder

Add it to your browser once:
  1. Open chrome://extensions (edge://extensions in Edge).
  2. Turn on Developer mode.
  3. Click Load unpacked and choose the folder above.

Keep the folder where it is. Run the same command later to update.
TEXT
  fi
}

# Runs only once the whole script has arrived.
main
