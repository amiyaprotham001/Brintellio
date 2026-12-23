#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
    echo "Run deployment as root." >&2
    exit 1
fi
if [[ "$#" -ne 2 ]]; then
    echo "Usage: deploy-release.sh /path/to/brintellio-backend-<id>.tar.gz <release-id>" >&2
    exit 2
fi

archive="$(realpath -- "$1")"
release_id="$2"
if [[ ! "${release_id}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$ ]]; then
    echo "Invalid release ID." >&2
    exit 2
fi
if [[ ! -f "${archive}" || -L "$1" || ! -f "${archive}.sha256" ]]; then
    echo "Release archive and its SHA-256 sidecar are required." >&2
    exit 1
fi
if [[ "$(node -p 'process.versions.node.split(".")[0]')" != "24" ]]; then
    echo "The VM must run Node.js 24.x." >&2
    exit 1
fi
(
    cd "$(dirname -- "${archive}")"
    sha256sum --check "$(basename -- "${archive}").sha256"
)
if tar -tzf "${archive}" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
    echo "Release archive contains an unsafe path." >&2
    exit 1
fi
archive_release_id="$(tar -xOzf "${archive}" ./.release-manifest | sed -n 's/^release=//p')"
if [[ "${archive_release_id}" != "${release_id}" ]]; then
    echo "Release ID does not match the archive manifest." >&2
    exit 1
fi

exec 9>/run/lock/brintellio-backend-deploy.lock
if ! flock -n 9; then
    echo "Another deployment or rollback is in progress." >&2
    exit 1
fi

root=/opt/brintellio
release_root="${root}/releases"
release_dir="${release_root}/release-${release_id}"
current="${root}/current"
previous="${root}/previous"
staging_dir="${release_root}/.staging-${release_id}-$$"
if [[ -e "${release_dir}" || -L "${release_dir}" ]]; then
    echo "Release already exists: ${release_dir}" >&2
    exit 1
fi
install -d -o root -g brintellio -m 0750 "${release_root}"
mkdir -m 0750 "${staging_dir}"
trap 'rm -rf -- "${staging_dir}"' EXIT
tar -xzf "${archive}" --no-same-owner -C "${staging_dir}"
if [[ ! -f "${staging_dir}/dist/server.js" || ! -f "${staging_dir}/node_modules/hono/package.json" || ! -f "${staging_dir}/.release-manifest" ]]; then
    echo "Release archive is incomplete." >&2
    exit 1
fi
chown -R root:brintellio "${staging_dir}"
find "${staging_dir}" -type d -exec chmod 0750 {} +
find "${staging_dir}" -type f -exec chmod 0640 {} +
mv -- "${staging_dir}" "${release_dir}"

old_target=""
if [[ -L "${current}" ]]; then
    old_target="$(readlink -f -- "${current}" || true)"
fi
activate() {
    local target="$1"
    local link="${root}/.current-$$"
    ln -s -- "${target}" "${link}"
    mv -Tf -- "${link}" "${current}"
}
healthy() {
    local attempt
    for attempt in $(seq 1 30); do
        if curl --fail --silent --show-error --max-time 2 http://127.0.0.1:3000/health/ready >/dev/null; then
            return 0
        fi
        sleep 1
    done
    return 1
}

activate "${release_dir}"
if ! systemctl restart brintellio-backend.service || ! healthy; then
    echo "New release failed local readiness; restoring previous release." >&2
    if [[ -n "${old_target}" && -d "${old_target}" ]]; then
        activate "${old_target}"
        systemctl restart brintellio-backend.service || true
    else
        rm -f -- "${current}"
        systemctl stop brintellio-backend.service || true
    fi
    journalctl -u brintellio-backend.service -n 100 --no-pager >&2 || true
    systemctl --no-pager --full status brintellio-backend.service >&2 || true
    rm -rf -- "${release_dir}"
    exit 1
fi

if [[ -n "${old_target}" && -d "${old_target}" ]]; then
    link="${root}/.previous-$$"
    ln -s -- "${old_target}" "${link}"
    mv -Tf -- "${link}" "${previous}"
fi

mapfile -t releases < <(find "${release_root}" -mindepth 1 -maxdepth 1 -type d -name 'release-*' -printf '%T@ %p\n' | sort -nr | cut -d' ' -f2-)
for obsolete in "${releases[@]:5}"; do
    if [[ "${obsolete}" != "${release_dir}" && "${obsolete}" != "${old_target}" ]]; then
        rm -rf -- "${obsolete}"
    fi
done
echo "Activated ${release_id}; /health/ready passed. Previous release retained for rollback."
