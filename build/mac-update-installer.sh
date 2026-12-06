#!/bin/bash
set -eu

parent_pid="$1"
target="$2"
workspace="$3"
staged="$workspace/incoming.app"
backup="$workspace/previous.app"
old_moved=0
promoted=0

if [[ ! "$parent_pid" =~ ^[1-9][0-9]*$ || "$target" != /*.app || "${workspace%/*}" != "${target%/*}" ||
      "${workspace##*/}" != .tantan-upgrade-* || ! -d "$workspace" || -L "$workspace" ||
      ! -d "$staged" || -L "$staged" || -e "$backup" || -L "$backup" ]]; then
  printf '%s\n' 'Invalid macOS update staging paths.'
  exit 1
fi

finish() {
  result=$?
  trap - EXIT
  set +e
  if [[ "$result" != 0 ]]; then
    printf 'Update failed at %s (status %s). Staging: %s\n' "$target" "$result" "$workspace"
    if [[ "$promoted" == 1 ]]; then
      /bin/mv -hn "$target" "$workspace/failed.app"
    fi
    if [[ "$old_moved" == 1 && ! -e "$target" && ! -L "$target" ]]; then
      /bin/mv -hn "$backup" "$target"
    fi
    if [[ -f "$workspace/ready" && ! -e "$backup" && -d "$target" && ! -L "$target" ]] && ! kill -0 "$parent_pid" 2>/dev/null; then
      /usr/bin/open -n "$target"
    fi
  else
    /bin/rm -rf -- "$workspace" || printf 'Could not clean installer staging at %s\n' "$workspace"
  fi
  exit "$result"
}
trap finish EXIT

for ((attempt = 0; attempt < 90; attempt++)); do
  kill -0 "$parent_pid" 2>/dev/null || break
  /bin/sleep 1
done
if kill -0 "$parent_pid" 2>/dev/null; then
  printf '%s\n' 'The old application did not exit within 90 seconds.'
  exit 1
fi
if [[ ! -f "$workspace/ready" || ! -d "$target" || -L "$target" ]]; then
  printf '%s\n' 'No clean shutdown authorization or installed bundle.'
  exit 1
fi

printf 'Replacing %s. Recovery bundle: %s\n' "$target" "$backup"
/bin/mv -hn "$target" "$backup"
if [[ -e "$target" || -L "$target" || ! -d "$backup" ]]; then exit 1; fi
old_moved=1
/bin/mv -hn "$staged" "$target"
if [[ -e "$staged" || ! -d "$target" || -L "$target" ]]; then exit 1; fi
promoted=1
/usr/bin/open -n "$target"
printf 'Relaunch requested for %s\n' "$target"
