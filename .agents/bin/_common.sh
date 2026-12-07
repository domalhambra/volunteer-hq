# Shared by the pi worker scripts. Sourced, not run.
# The mailbox lives in the main checkout's .agents folder, found through git's
# common directory, so every worktree of this repo shares one mailbox.

kit_bin_dir() { cd "$(dirname "$0")" && pwd -P; }

kit_main_checkout() {
  local common
  common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || {
    echo "Not inside a git checkout of this repo." >&2; return 1; }
  dirname "$common"
}

kit_mailbox() {
  if [ -n "${AGENT_MAILBOX:-}" ]; then echo "$AGENT_MAILBOX"; return; fi
  echo "$(kit_main_checkout)/.agents"
}

kit_ensure_mailbox() {
  local mb=$1
  mkdir -p "$mb/requests" "$mb/responses" "$mb/done" "$mb/logs" "$mb/workers"
  # Keep the mailbox out of git on every branch, including ones whose
  # .gitignore predates this kit.
  local exclude
  exclude="$(git -C "$mb/.." rev-parse --path-format=absolute --git-common-dir 2>/dev/null)/info/exclude"
  if [ -f "$exclude" ] && ! grep -qx '/.agents/requests/' "$exclude"; then
    printf '%s\n' '/.agents/requests/' '/.agents/responses/' '/.agents/done/' \
      '/.agents/logs/' '/.agents/workers/' >> "$exclude"
  fi
}
