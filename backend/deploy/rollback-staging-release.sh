#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 || "$#" -gt 1 ]]; then
    echo "Usage: rollback-staging-release.sh [release-id] (run as root)." >&2
    exit 2
fi

release_id="${1:-${STAGING_RELEASE_ID:-}}"
if [[ ! "${release_id}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$ ]]; then
    echo "A valid release ID is required." >&2
    exit 2
fi

root=/opt/brintellio
current="${root}/current"
active="$(readlink -f -- "${current}" || true)"
if [[ -z "${active}" || ! -f "${active}/.release-manifest" ]]; then
    echo "BRINTELLIO_ROLLBACK_NOT_NEEDED:${release_id}:no-active-release"
    exit 0
fi
active_id="$(sed -n 's/^release=//p' "${active}/.release-manifest")"
if [[ "${active_id}" != "${release_id}" ]]; then
    echo "BRINTELLIO_ROLLBACK_NOT_NEEDED:${release_id}:active-${active_id}"
    exit 0
fi

rollback_script="${root}/ops/releases/${release_id}/deploy/rollback-release.sh"
if [[ -L "${rollback_script}" || ! -f "${rollback_script}" ]]; then
    echo "No verified rollback script exists for ${release_id}." >&2
    exit 1
fi
if bash "${rollback_script}"; then
    echo "BRINTELLIO_ROLLBACK_OK:${release_id}"
    exit 0
fi

echo "Previous release did not pass its local readiness check; stopping the failed staging release." >&2
systemctl stop brintellio-backend.service || true
if [[ "$(readlink -f -- "${current}" || true)" == "${active}" ]]; then
    rm -f -- "${current}"
fi
echo "BRINTELLIO_ROLLBACK_STOPPED:${release_id}" >&2
exit 1
