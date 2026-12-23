#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
    echo "Run this installer as root." >&2
    exit 1
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
environment_file=/etc/brintellio/backend.env

if ! command -v systemctl >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
    echo "systemd and Node.js 24 are required before installation." >&2
    exit 1
fi
node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "${node_major}" != "24" ]]; then
    echo "Expected Node.js 24.x, found $(node --version)." >&2
    exit 1
fi
if [[ ! -f "${environment_file}" || -L "${environment_file}" ]]; then
    echo "Create ${environment_file} from backend.env.example and set real production values first." >&2
    exit 1
fi
if ! grep -qx 'NODE_ENV=production' "${environment_file}"; then
    echo "NODE_ENV=production must be set in ${environment_file}." >&2
    exit 1
fi

if ! getent group brintellio >/dev/null 2>&1; then
    groupadd --system brintellio
fi
if ! id -u brintellio >/dev/null 2>&1; then
    useradd --system --gid brintellio --home-dir /opt/brintellio --shell /usr/sbin/nologin brintellio
fi

install -d -o root -g brintellio -m 0750 /opt/brintellio /opt/brintellio/releases /opt/brintellio/ops
install -d -o root -g root -m 0750 /etc/brintellio
chown root:brintellio "${environment_file}"
chmod 0640 "${environment_file}"
install -o root -g root -m 0644 "${script_dir}/brintellio-backend.service" /etc/systemd/system/brintellio-backend.service

systemctl daemon-reload
systemctl enable brintellio-backend.service
echo "Service installed. Deploy the first release with deploy-release.sh, then start it with systemctl."
