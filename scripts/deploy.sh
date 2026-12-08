#!/usr/bin/env bash
set -Eeuo pipefail

usage() {
  cat <<'HELP'
Usage: npm run deploy -- [--prepare | --check | --rollback] [options]

  --prepare       Build the first managed release without checking the live site.
  --check         Check that Nginx serves the currently selected release.
  --rollback      Switch to the previous release, then verify it.
  --branch NAME   Branch to deploy (default: main).
  --skip-install  Skip npm ci when dependencies already match the lockfile.
  --verify        Retained for npm compatibility; live verification is mandatory
                  except during --prepare.
HELP
}

mode=publish
branch="${DEPLOY_BRANCH:-main}"
skip_install=0
while (($#)); do
  case "$1" in
    --prepare|--check|--rollback)
      [[ "$mode" == publish ]] || { echo "Select only one deployment mode." >&2; exit 2; }
      mode="${1#--}"
      shift ;;
    --branch) branch="${2:?Missing branch name}"; shift 2 ;;
    --skip-install) skip_install=1; shift ;;
    --verify) shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unsupported option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

fail() { echo "$*" >&2; exit 1; }

cd "$(dirname -- "${BASH_SOURCE[0]}")/.."
repo_root="$PWD"
root="$repo_root/dist/deploy"
generated_manifest=apps/chinese-telecode/public/corpora/manifest.json

[[ -d .git ]] || fail "Run deployment from the server's Git checkout."
command -v flock >/dev/null || fail "flock (util-linux) is required on the deployment server."
[[ ! -L dist && ! -L "$root" ]] || fail "dist and dist/deploy must not be symbolic links."
mkdir -p -- "$root"
exec 9>"$root/.lock"
flock -n 9 || fail "Another deployment is running."

old_state=
stage=
next_state=
switched=0
committed=0
restore_manifest=0

swap_link() {
  local destination="$1" target="$2"
  # Both names are in the same directory and on the same filesystem.
  ln -s -- "$target" "$root/.swap.$$"
  mv -Tf -- "$root/.swap.$$" "$root/$destination"
}

cleanup() {
  local rc=$? reverted=1
  trap - EXIT
  set +e
  rm -f -- "$root/.swap.$$"
  if (( switched && ! committed )); then
    if [[ -n "$old_state" ]]; then
      swap_link state "$old_state" && echo "Restored the previous live release." >&2 || reverted=0
    else
      rm -f -- "$root/state" || reverted=0
    fi
  fi
  if (( ! reverted )); then
    echo "Automatic restore failed. Kept all release files for recovery." >&2
    rc=1
  elif (( ! committed )); then
    [[ -z "$next_state" ]] || rm -rf -- "$root/$next_state"
    [[ -z "$stage" ]] || rm -rf -- "$root/$stage"
  fi
  if (( restore_manifest )); then
    git restore -- "$generated_manifest" || rc=1
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

active=
previous=
if [[ -e "$root/state" || -L "$root/state" ]]; then
  old_state="$(readlink -- "$root/state")" || fail "Invalid deployment state."
  [[ "$old_state" =~ ^state\.[a-zA-Z0-9]{8}$ ]] || fail "Invalid deployment state."
  active="$(readlink -- "$root/$old_state/current")" || fail "No current release recorded."
  previous="$(readlink -- "$root/$old_state/previous" || true)"
  for release in "$active" "$previous"; do
    [[ -n "$release" ]] || continue
    [[ "$release" =~ ^\.\./release\.[a-zA-Z0-9]{8}$ && -f "$root/$old_state/$release/index.html" ]] ||
      fail "A recorded release is missing or invalid."
  done
  active="${active#../}"
  previous="${previous#../}"
fi

if [[ "$mode" == prepare ]]; then
  [[ -z "$active" ]] || fail "Already prepared. Use --check or a normal deploy."
else
  [[ -n "$active" ]] || fail "No managed release. Run --prepare, then configure Nginx as described in README."
fi

if [[ -L "$root/current" ]]; then
  [[ "$(readlink -- "$root/current")" == state/current ]] || fail "Unexpected dist/deploy/current target."
elif [[ -e "$root/current" ]]; then
  fail "dist/deploy/current exists and is not a managed link."
else
  ln -s -- state/current "$root/current"
fi

verify_site() {
  local site="$1" index route
  for index in "$site/index.html" "$site"/*/index.html; do
    [[ -f "$index" ]] || continue
    route="${index#"$site"/}"
    route="/${route%index.html}"
    echo "Verifying $route"
    if ! curl --fail --silent --show-error --compressed --max-time 20 \
      --proto '=http,https' --header 'Cache-Control: no-cache' \
      -- "${verify_url%/}$route" | cmp -s "$index" -; then
      echo "Live content did not match the release at $route." >&2
      return 1
    fi
  done
}

if [[ "$mode" != prepare ]]; then
  command -v curl >/dev/null || fail "curl is required for live verification."
  verify_url="$(node --input-type=module -e '
    import { loadSiteEnv } from "./scripts/site-footer.mjs";
    const value = (await loadSiteEnv()).DEPLOY_URL ?? "";
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash)
      throw new Error("Set DEPLOY_URL to the site URL without credentials, a query, or a fragment.");
    process.stdout.write(url.href);
  ')" || fail "Set DEPLOY_URL in the server's local .env."
fi

if [[ "$mode" == check ]]; then
  verify_site "$root/$active"
  echo "Live release matches."
  exit 0
fi

if [[ "$mode" == rollback ]]; then
  [[ -n "$previous" ]] || fail "There is no previous managed release."
  candidate="$previous"
else
  git diff --quiet || fail "Tracked files have local changes; commit or stash them before deploying."
  git diff --cached --quiet || fail "Staged changes exist; commit or stash them before deploying."
  git fetch origin "$branch"
  git switch "$branch"
  git pull --ff-only origin "$branch"

  if (( ! skip_install )); then npm ci; fi
  stage="$(mktemp -d "$root/release.XXXXXXXX")"
  stage="${stage##*/}"
  git ls-files --error-unmatch "$generated_manifest" >/dev/null 2>&1 && restore_manifest=1
  SITE_BUILD_DIR="$root/$stage" npm run build:site
  if (( restore_manifest )); then
    git restore -- "$generated_manifest"
    restore_manifest=0
  fi
  node scripts/validate-site.mjs "$root/$stage" "${verify_url:-http://localhost/}"
  chmod 755 -- "$root/$stage"
  candidate="$stage"
fi

next_state="$(mktemp -d "$root/state.XXXXXXXX")"
next_state="${next_state##*/}"
chmod 755 -- "$root/$next_state"
ln -s -- "../$candidate" "$root/$next_state/current"
if [[ -n "$active" ]]; then
  ln -s -- "../$active" "$root/$next_state/previous"
fi

switched=1
swap_link state "$next_state"
if [[ "$mode" != prepare ]]; then
  verify_site "$root/$candidate"
fi
committed=1

shopt -s nullglob
for path in "$root"/state.* "$root"/release.*; do
  name="${path##*/}"
  [[ "$name" =~ ^(state|release)\.[a-zA-Z0-9]{8}$ ]] || continue
  [[ "$name" == "$next_state" || "$name" == "$candidate" || "$name" == "$active" ]] && continue
  [[ -d "$path" && ! -L "$path" ]] || continue
  rm -rf -- "$path"
done

case "$mode" in
  prepare) echo "Prepared $root/current. Configure Nginx, then run npm run deploy -- --check." ;;
  rollback) echo "Rollback complete." ;;
  *) echo "Deploy complete." ;;
esac
