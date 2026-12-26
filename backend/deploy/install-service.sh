#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
    echo "Run this installer as root." >&2
    exit 1
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
runtime_file=/etc/brintellio/backend.runtime

if ! command -v systemctl >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
    echo "systemd and Node.js 24 are required before installation." >&2
    exit 1
fi
node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "${node_major}" != "24" ]]; then
    echo "Expected Node.js 24.x, found $(node --version)." >&2
    exit 1
fi
if [[ ! -f "${runtime_file}" || -L "${runtime_file}" ]]; then
    echo "Create the non-secret runtime config at ${runtime_file} first." >&2
    exit 1
fi
if ! grep -Eq '^KEY_VAULT_URL=https://[A-Za-z0-9-]+\.vault\.azure\.net$' "${runtime_file}" \
    || ! grep -Eq '^SUPABASE_URL_EXPECTED=https://[^/[:space:]]+$' "${runtime_file}" \
    || ! grep -qx 'NODE_ENV=production' "${runtime_file}" \
    || ! grep -qx 'HOST=127.0.0.1' "${runtime_file}" \
    || ! grep -qx 'PORT=3000' "${runtime_file}" \
    || ! grep -Eq '^FRONTEND_ORIGINS=https://[^,]+$' "${runtime_file}"; then
    echo "Runtime config must contain valid Key Vault and expected Supabase URLs, production mode, loopback host, port 3000, and one exact HTTPS frontend origin." >&2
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
chown root:brintellio "${runtime_file}"
chmod 0640 "${runtime_file}"
install -o root -g root -m 0644 "${script_dir}/brintellio-backend.service" /etc/systemd/system/brintellio-backend.service

systemctl daemon-reload
systemctl enable brintellio-backend.service
echo "Service installed. Runtime secrets are loaded from Key Vault through the VM managed identity."
echo "Populate all required Key Vault secrets, deploy a verified release, then start it with systemctl."
