#!/usr/bin/env bash
# Start the project's Unity editor, cleaning up everything that blocks startup.
#
# `_Recovery` folders make Unity open a modal "recovered scene" dialog that
# nobody can answer when the editor is started detached (and the picker blocks
# the whole main thread, so the MCP control server never comes up). They are
# deleted unconditionally before launching.
#
# Usage:
#   ./unity.sh start     # clean + launch (default)
#   ./unity.sh stop      # terminate every instance, clear the lock
#   ./unity.sh restart   # stop then start
#
# Env:
#   UNITY_EDITOR  path to the editor binary (default: the 6000.4.4f1 install)
#   UNITY_GFX     graphics flag       (default: -force-vulkan; the OpenXR shim
#                 needs `-force-vulkan` for its eye-texture blit path, since it
#                 reaches Unity's VkDevice through IUnityGraphicsVulkan)
#   UNITY_WORKERS parallel import job workers (default: 4). Unity sizes this
#                 from the CPU count, and on a big project the workers plus the
#                 asset import workers eat the RAM budget: the machine starts
#                 swapping and the editor looks frozen while it reimports.

set -euo pipefail

PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EDITOR="${UNITY_EDITOR:-$HOME/Unity/Hub/Editor/6000.4.4f1/Editor/Unity}"
GFX="${UNITY_GFX:--force-vulkan}"
WORKERS="${UNITY_WORKERS:-4}"

# `pgrep -f 'Unity.real'` matches the *bash command line running this script*
# too (the pattern is on it), so every check must exclude the shell itself.
# The bracket trick (`[U]nity.real`) keeps the literal string out of our own
# command line, which is what made `start` believe an editor was always up.
stop() {
  pgrep -f '[U]nity.real' >/dev/null 2>&1 || { echo "no editor running"; return 0; }
  pgrep -f '[U]nity.real' | xargs -r kill -TERM 2>/dev/null || true
  for _ in $(seq 1 25); do
    pgrep -f '[U]nity.real -projectpath' >/dev/null 2>&1 || break
    sleep 1
  done
  pgrep -f '[U]nity.real' | xargs -r kill -9 2>/dev/null || true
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
  clean_recovery
  if pgrep -f '[U]nity.real -projectpath' >/dev/null 2>&1; then
    echo "an editor is already running for this project; stop it first" >&2
    exit 1
  fi
  rm -f "$PROJECT/Temp/UnityLockfile"

  # --- Vulkan / OpenXR requirements for the Linux shim ----------------------
  #
  # UNITY_OPENXR_LINUX_VULKAN_LAYER=1 activates the implicit Vulkan layer built
  # by Native/vulkan_timeline_layer (install it with that directory's
  # build.sh). SteamVR's OpenXR runtime calls `vkWaitSemaphoresKHR` while
  # compositing; Unity never enables VK_KHR_timeline_semaphore on its own
  # VkDevice, so the loader trampoline has a NULL dispatch slot and vrclient
  # jumps to address 0 the moment the session goes VISIBLE. The layer adds the
  # extension to vkCreateDevice. It is inert without this variable.
  export UNITY_OPENXR_LINUX_VULKAN_LAYER="${UNITY_OPENXR_LINUX_VULKAN_LAYER:-1}"

  # SteamVR ships the loader its own runtime is built against; the copy inside
  # the OpenXR package is an older, minimal build. Prefer SteamVR's when present.
  STEAMVR_LOADER="$HOME/.local/share/Steam/steamapps/common/SteamVR/bin/linux64/libopenxr_loader.so"
  if [ -z "${XR_LOADER_PATH:-}" ] && [ -f "$STEAMVR_LOADER" ]; then
    export XR_LOADER_PATH="$STEAMVR_LOADER"
  fi

  nohup setsid "$EDITOR" -projectpath "$PROJECT" \
    -acceptSoftwareTermsForThisRunOnly "$GFX" \
    -job-worker-count "$WORKERS" -background-job-worker-count "$WORKERS" \
    >"${UNITY_STDOUT:-/tmp/unity_stdout.log}" 2>&1 &
  sleep 2
  echo "launched $(pgrep -f '[U]nity.real -projectpath' | wc -l) instance(s)"
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  restart) stop; start ;;
  *) echo "usage: $0 {start|stop|restart}" >&2; exit 2 ;;
esac
