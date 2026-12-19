#!/usr/bin/env bash
# Start the project's Unity editor, cleaning up everything that blocks startup.
#
# `_Recovery` folders and `Temp/__Backupscenes` make Unity open a modal
# "recovered scene" dialog that nobody can answer when the editor is started
# detached, and the picker blocks the whole main thread, so the MCP control
# server never comes up. They are deleted unconditionally before launching.
#
# Usage:
#   ./unity.sh start     # clean + launch (default)
#   ./unity.sh stop      # terminate every instance, clear the lock
#   ./unity.sh restart   # stop then start
#
# Env:
#   UNITY_EDITOR  path to the editor binary. Default: the editor installed for
#                 the version the project was last saved with, read from
#                 ProjectSettings/ProjectVersion.txt
#   UNITY_GFX     graphics flag       (default: -force-vulkan; the OpenXR
#                 package presents through Vulkan, it reaches Unity's VkDevice
#                 through IUnityGraphicsVulkan)
#   UNITY_WORKERS parallel import job workers (default: 4). Unity sizes this
#                 from the CPU count, and on a big project the workers plus the
#                 asset import workers eat the RAM budget: the machine starts
#                 swapping and the editor looks frozen while it reimports.

set -euo pipefail

PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GFX="${UNITY_GFX:--force-vulkan}"
WORKERS="${UNITY_WORKERS:-4}"

# Instances of *this* project, whatever editor version they run: matching on the
# project flag alone keeps the shell running this script (whose command line can
# carry the same path) out of the list.
instances() { pgrep -f -- "-projectpath $PROJECT" 2>/dev/null || true; }

# Version Unity last saved the project with. Unity rewrites this file on every
# save, so it is the one place that says which editor opens the project.
project_version() {
  sed -n 's/^m_EditorVersion: *//p' "$PROJECT/ProjectSettings/ProjectVersion.txt" 2>/dev/null | head -1
}

# Editor binary installed for `version`, in the places Unity installs one.
editor_for() {
  local version="$1" candidate
  [ -n "$version" ] || return 1
  for candidate in \
    "$HOME/Unity/Hub/Editor/$version/Editor/Unity" \
    "$HOME/.local/share/unity3d/Editor/$version/Editor/Unity" \
    "/opt/Unity/$version/Editor/Unity" \
    "/opt/unity/$version/Editor/Unity" \
    "/usr/share/unity3d/Editor/$version/Editor/Unity"
  do
    [ -x "$candidate" ] && { printf '%s\n' "$candidate"; return 0; }
  done
  return 1
}

resolve_editor() {
  if [ -n "${UNITY_EDITOR:-}" ]; then
    EDITOR="$UNITY_EDITOR"
    return 0
  fi
  local version
  version="$(project_version || true)"
  if EDITOR="$(editor_for "$version")"; then
    return 0
  fi
  echo "no Unity editor installed for version '${version:-unknown}' (ProjectSettings/ProjectVersion.txt)" >&2
  echo "looked in ~/Unity/Hub/Editor, ~/.local/share/unity3d/Editor, /opt; set UNITY_EDITOR to override" >&2
  return 1
}

stop() {
  [ -n "$(instances)" ] || { echo "no editor running"; return 0; }
  instances | xargs -r kill -TERM 2>/dev/null || true
  for _ in $(seq 1 25); do
    [ -n "$(instances)" ] || break
    sleep 1
  done
  instances | xargs -r kill -9 2>/dev/null || true
  sleep 1
  rm -f "$PROJECT/Temp/UnityLockfile"
  echo "stopped"
}

clean_recovery() {
  local found=0
  for dir in \
    "$PROJECT/_Recovery" \
    "$PROJECT/Assets/_Recovery" \
    "$PROJECT/Temp/_Recovery" \
    "$PROJECT/Temp/__Backupscenes" \
    "$HOME/.config/unity3d/_Recovery"
  do
    if [ -e "$dir" ]; then
      rm -rf "$dir"
      echo "removed $dir"
      found=1
    fi
  done
  # `Temp/__Backupscenes/*.backup` is what raises the "Recovering Scene Backups"
  # dialog — a modal on the main thread, so the editor never finishes loading
  # and the control server never starts. It is recreated after an editor that
  # did not close cleanly, which is every restart after a frozen instance.
  rm -rf "$PROJECT/Temp/__Backupscenes" 2>/dev/null || true
  # A stale recovery record next to the log also re-opens the dialog.
  rm -f "$PROJECT"/Temp/UnityTempFile-* 2>/dev/null || true
  if [ "$found" -eq 0 ]; then
    echo "no recovery backups"
  fi
}

start() {
  resolve_editor
  clean_recovery
  if [ -n "$(instances)" ]; then
    echo "an editor is already running for this project; stop it first" >&2
    exit 1
  fi
  rm -f "$PROJECT/Temp/UnityLockfile"

  nohup setsid "$EDITOR" -projectpath "$PROJECT" \
    -acceptSoftwareTermsForThisRunOnly "$GFX" \
    -job-worker-count "$WORKERS" -background-job-worker-count "$WORKERS" \
    >"${UNITY_STDOUT:-/tmp/unity_stdout.log}" 2>&1 &
  sleep 2
  echo "launched $(instances | wc -l) instance(s)"
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  restart) stop; start ;;
  *) echo "usage: $0 {start|stop|restart}" >&2; exit 2 ;;
esac
