#!/usr/bin/env bash
set -Eeuo pipefail

usage() {
  cat <<'EOF'
Usage:
  ./scripts/deploy.sh [options]

Options:
  --branch <name>       Branch to deploy. Default: main
  --copy-to <path>      Copy dist/site/ to another web root after build
  --reload-nginx        Run nginx config test and reload nginx after deploy
  --skip-install        Skip npm ci
  --verify              Verify the published pages at the locally configured DEPLOY_URL
  -h, --help            Show this help

Examples:
  ./scripts/deploy.sh
  ./scripts/deploy.sh --reload-nginx
  npm run deploy
EOF
}

BRANCH="${DEPLOY_BRANCH:-main}"
COPY_TO="${DEPLOY_COPY_TO:-}"
RELOAD_NGINX="${DEPLOY_RELOAD_NGINX:-0}"
SKIP_INSTALL=0
VERIFY=0
GENERATED_FILES=(
  "apps/chinese-telecode/public/corpora/manifest.json"
)

while [[ $# -gt 0 ]]; do
  case "$1" in
    --branch)
      BRANCH="${2:?Missing branch name}"
      shift 2
      ;;
    --copy-to)
      COPY_TO="${2:?Missing copy target path}"
      shift 2
      ;;
    --reload-nginx)
      RELOAD_NGINX=1
      shift
      ;;
    --skip-install)
      SKIP_INSTALL=1
      shift
      ;;
    --verify)
      VERIFY=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 2
      ;;
  esac
done

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

run() {
  echo "+ $*"
  "$@"
}

restore_generated_files() {
  for file in "${GENERATED_FILES[@]}"; do
    if [[ -e "${file}" ]]; then
      run git restore -- "${file}"
    fi
  done
}

read_deploy_value() {
  node --input-type=module -e '
    import { loadSiteEnv } from "./scripts/site-footer.mjs";
    const env = await loadSiteEnv();
    process.stdout.write(env[process.argv[1]] ?? "");
  ' "$1"
}

verify_page() {
  local file="$1" route="$2"
  echo "Verifying ${route}"
  if ! curl --fail --silent --show-error --compressed --max-time 20 \
    --proto '=http,https' --header 'Cache-Control: no-cache' \
    -- "${VERIFY_URL%/}${route}" | cmp -s "${file}" -; then
    echo "Verification failed for ${route}: the server did not return the expected HTML." >&2
    return 1
  fi
}

if [[ ! -d .git ]]; then
  echo "This script must run inside a git checkout." >&2
  exit 1
fi

if [[ "${VERIFY}" == "1" ]]; then
  VERIFY_URL="$(read_deploy_value DEPLOY_URL)"
  if [[ -z "${VERIFY_URL}" ]]; then
    echo "Set DEPLOY_URL in the server's .env file or environment before deploying." >&2
    exit 1
  fi
  if ! command -v curl >/dev/null 2>&1; then
    echo "curl is required for deployment verification." >&2
    exit 1
  fi
  if [[ -z "${COPY_TO}" ]]; then
    COPY_TO="$(read_deploy_value DEPLOY_COPY_TO)"
  fi
fi

restore_generated_files

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "Tracked files have local changes. Commit, stash, or reset them before deploying." >&2
  git status --short --untracked-files=no >&2
  exit 1
fi

echo "Deploying ${REPO_ROOT}"
run git fetch origin "${BRANCH}"
run git checkout "${BRANCH}"
run git pull --ff-only origin "${BRANCH}"

if [[ "${SKIP_INSTALL}" != "1" ]]; then
  run npm ci
fi

run npm run build:site
restore_generated_files

SITE_DIR="${REPO_ROOT}/dist/site"
if [[ ! -f "${SITE_DIR}/index.html" ]]; then
  echo "Build did not produce ${SITE_DIR}/index.html" >&2
  exit 1
fi

if [[ -n "${COPY_TO}" ]]; then
  if ! command -v rsync >/dev/null 2>&1; then
    echo "rsync is required for --copy-to. Install it or point nginx directly at ${SITE_DIR}." >&2
    exit 1
  fi
  run mkdir -p "${COPY_TO}"
  run rsync -a --delete "${SITE_DIR}/" "${COPY_TO}/"
  echo "Copied site to ${COPY_TO}"
else
  echo "Site is ready at ${SITE_DIR}"
fi

if [[ "${RELOAD_NGINX}" == "1" ]]; then
  run sudo nginx -t
  run sudo systemctl reload nginx
fi

if [[ "${VERIFY}" == "1" ]]; then
  verify_page "${SITE_DIR}/index.html" "/"
  for index in "${SITE_DIR}"/*/index.html; do
    [[ -f "${index}" ]] || continue
    route="${index#"${SITE_DIR}/"}"
    verify_page "${index}" "/${route%index.html}"
  done
fi

echo "Deploy complete."
