#!/usr/bin/env bash
# Usage (as root on the box):
#   deploy.sh            build the pinned release, switch to it, smoke-test, roll back on failure
#   deploy.sh rollback   switch to the previous release and smoke-test
# Env: CERTBOT_EMAIL (optional) for Let's Encrypt registration.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=versions.env
source "${SCRIPT_DIR}/versions.env"

APP_ROOT=/opt/lobby
REPO_DIR="${APP_ROOT}/repo"
RELEASES_DIR="${APP_ROOT}/releases"
CURRENT_LINK="${APP_ROOT}/current"
SERVICE_NAME=lobby
SERVER_PORT=3001
CERT_PATH="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"

log() { printf '== %s\n' "$*" >&2; }

ensure_swap() {
  if swapon --show=NAME --noheadings | grep -q '^/swapfile$'; then return; fi
  log "adding 1G swap file"
  [ -f /swapfile ] || { fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile; }
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
}

ensure_packages() {
  log "installing packages"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq nginx certbot python3-certbot-nginx ufw git curl unzip ca-certificates
}

ensure_bun() {
  if [ -x /usr/local/bin/bun ] && [ "$(/usr/local/bin/bun --version)" = "${BUN_VERSION}" ]; then return; fi
  log "installing bun ${BUN_VERSION}"
  local workdir
  workdir="$(mktemp -d)"
  curl -fsSL -o "${workdir}/bun.zip" \
    "https://github.com/oven-sh/bun/releases/download/bun-v${BUN_VERSION}/bun-linux-x64-baseline.zip"
  unzip -q -o "${workdir}/bun.zip" -d "${workdir}"
  install -m 0755 "${workdir}"/bun-linux-x64-baseline/bun /usr/local/bin/bun
  rm -rf "${workdir}"
}

ensure_user_and_dirs() {
  id lobby >/dev/null 2>&1 || useradd --system --home-dir "${APP_ROOT}" --shell /usr/sbin/nologin lobby
  mkdir -p "${RELEASES_DIR}"
}

ensure_firewall() {
  log "configuring firewall (22, 80, 443)"
  ufw allow 22/tcp >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw --force enable >/dev/null
}

sync_repo() {
  log "fetching pinned commits"
  if [ ! -d "${REPO_DIR}/.git" ]; then git clone --no-checkout "${REPO_URL}" "${REPO_DIR}"; fi
  git -C "${REPO_DIR}" fetch --quiet origin "${SERVER_SHA}" "${CLIENT_SHA}"
}

build_release() {
  local release_dir="${RELEASES_DIR}/$(date +%Y%m%d%H%M%S)-${SERVER_SHA:0:7}-${CLIENT_SHA:0:7}"
  log "building ${release_dir}"
  mkdir -p "${release_dir}"
  git -C "${REPO_DIR}" archive "${SERVER_SHA}" server | tar -x -C "${release_dir}"
  git -C "${REPO_DIR}" archive "${CLIENT_SHA}" client | tar -x -C "${release_dir}"
  (cd "${release_dir}/server" && /usr/local/bin/bun install --frozen-lockfile --production >&2)
  (cd "${release_dir}/client" && /usr/local/bin/bun install --frozen-lockfile >&2 && /usr/local/bin/bun run build >&2)
  rm -rf "${release_dir}/client/node_modules"
  chown -R root:root "${release_dir}"
  printf '%s' "${release_dir}"
}

install_service_and_site() {
  install -m 0644 "${SCRIPT_DIR}/lobby.service" "/etc/systemd/system/${SERVICE_NAME}.service"
  systemctl daemon-reload
  systemctl enable "${SERVICE_NAME}" >/dev/null 2>&1
  if [ ! -f "${CERT_PATH}" ]; then
    sed "s/__DOMAIN__/${DOMAIN}/" "${SCRIPT_DIR}/nginx-site.conf" > "/etc/nginx/sites-available/${DOMAIN}"
  fi
  ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
  rm -f /etc/nginx/sites-enabled/default
  nginx -t
}

smoke_test() {
  log "smoke test"
  local attempt
  for attempt in 1 2 3 4 5 6 7 8 9 10; do
    curl -fsS "http://127.0.0.1:${SERVER_PORT}/healthz" >/dev/null && break
    [ "${attempt}" = 10 ] && return 1
    sleep 1
  done
  curl -fsS -H "Host: ${DOMAIN}" http://127.0.0.1/healthz | grep -q ok || return 1
  curl -fsS -H "Host: ${DOMAIN}" http://127.0.0.1/ | grep -qi '<div id="root"' || return 1
  curl -fsS -H "Host: ${DOMAIN}" 'http://127.0.0.1/socket.io/?EIO=4&transport=polling' | grep -q sid || return 1
  local upgrade_status
  upgrade_status="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 -H "Host: ${DOMAIN}" \
    -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
    -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
    'http://127.0.0.1/socket.io/?EIO=4&transport=websocket' || true)"
  [ "${upgrade_status}" = 101 ] || { echo "websocket upgrade returned ${upgrade_status}"; return 1; }
}

activate_release() {
  local release_dir="$1"
  ln -sfn "${release_dir}" "${CURRENT_LINK}.new"
  mv -T "${CURRENT_LINK}.new" "${CURRENT_LINK}"
  systemctl restart "${SERVICE_NAME}"
  systemctl reload nginx 2>/dev/null || systemctl restart nginx
}

issue_certificate() {
  [ -f "${CERT_PATH}" ] && { log "certificate already present"; return; }
  local public_ip resolved_ip
  public_ip="$(curl -fsS https://api.ipify.org)"
  resolved_ip="$(getent ahostsv4 "${DOMAIN}" | awk 'NR==1{print $1}' || true)"
  if [ "${resolved_ip}" != "${public_ip}" ]; then
    log "SKIPPING certificate: ${DOMAIN} resolves to '${resolved_ip}', this box is ${public_ip}. Re-run deploy.sh once DNS points here."
    return
  fi
  log "issuing certificate"
  local email_args=(--register-unsafely-without-email)
  [ -n "${CERTBOT_EMAIL:-}" ] && email_args=(--email "${CERTBOT_EMAIL}")
  certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos --redirect "${email_args[@]}"
  systemctl is-enabled certbot.timer >/dev/null
}

rollback() {
  local previous_release
  previous_release="$(ls -1d "${RELEASES_DIR}"/* | grep -vxF "$(readlink -f "${CURRENT_LINK}")" | tail -n 1)"
  [ -n "${previous_release}" ] || { echo "no previous release to roll back to" >&2; return 1; }
  log "rolling back to ${previous_release}"
  activate_release "${previous_release}"
  smoke_test
}

deploy() {
  ensure_swap
  ensure_packages
  ensure_bun
  ensure_user_and_dirs
  ensure_firewall
  sync_repo
  local previous_release=""
  [ -L "${CURRENT_LINK}" ] && previous_release="$(readlink -f "${CURRENT_LINK}")"
  local new_release
  new_release="$(build_release | tail -n 1)"
  install_service_and_site
  activate_release "${new_release}"
  if ! smoke_test; then
    echo "smoke test failed" >&2
    if [ -n "${previous_release}" ]; then
      activate_release "${previous_release}"
      smoke_test && echo "rolled back to ${previous_release}" >&2
    fi
    return 1
  fi
  issue_certificate
  log "deployed ${new_release}"
}

case "${1:-deploy}" in
  deploy) deploy ;;
  rollback) rollback ;;
  *) echo "usage: $0 [deploy|rollback]" >&2; exit 2 ;;
esac
