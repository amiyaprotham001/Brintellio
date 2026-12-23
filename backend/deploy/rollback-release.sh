#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
    echo "Run rollback as root." >&2
    exit 1
fi
if [[ "$#" -gt 1 ]]; then
    echo "Usage: rollback-release.sh [release-id]" >&2
    exit 2
fi

root=/opt/brintellio
release_root="${root}/releases"
current="${root}/current"
previous="${root}/previous"
exec 9>/run/lock/brintellio-backend-deploy.lock
if ! flock -n 9; then
    echo "Another deployment or rollback is in progress." >&2
    exit 1
fi

if [[ "$#" -eq 1 ]]; then
    release_id="$1"
    if [[ ! "${release_id}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$ ]]; then
        echo "Invalid release ID." >&2
        exit 2
    fi
    target="${release_root}/release-${release_id}"
else
    target="$(readlink -f -- "${previous}" || true)"
fi
if [[ -z "${target}" || -L "${target}" || ! -d "${target}" || "${target}" != "${release_root}"/release-* \
    || ! -f "${target}/dist/server.js" || ! -f "${target}/.release-manifest" ]]; then
    echo "No valid rollback release exists." >&2
    exit 1
fi
if [[ "$(node -p 'process.versions.node.split(".")[0]')" != "24" ]]; then
    echo "The VM must run Node.js 24.x." >&2
    exit 1
fi

old_target="$(readlink -f -- "${current}" || true)"
activate() {
    local destination="$1"
    local link="${root}/.current-$$"
    ln -s -- "${destination}" "${link}"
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

activate "${target}"
if ! systemctl restart brintellio-backend.service || ! healthy; then
    echo "Rollback release failed readiness; restoring the release that was active before rollback." >&2
    if [[ -n "${old_target}" && -d "${old_target}" ]]; then
        activate "${old_target}"
        systemctl restart brintellio-backend.service || true
    else
        rm -f -- "${current}"
        systemctl stop brintellio-backend.service || true
    fi
    journalctl -u brintellio-backend.service -n 100 --no-pager >&2 || true
    exit 1
fi

if [[ -n "${old_target}" && -d "${old_target}" ]]; then
    link="${root}/.previous-$$"
    ln -s -- "${old_target}" "${link}"
    mv -Tf -- "${link}" "${previous}"
fi
echo "Rolled back to ${target}; /health/ready passed."
