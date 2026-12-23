#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
    echo "Run config validation as root in the Linux CI job." >&2
    exit 1
fi
for command in nginx systemd-analyze openssl sed; do
    if ! command -v "${command}" >/dev/null 2>&1; then
        echo "Missing validation tool: ${command}" >&2
        exit 1
    fi
done

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
temp_dir="$(mktemp -d)"
trap 'rm -rf -- "${temp_dir}"' EXIT
prefix="${temp_dir}/nginx-prefix"
install -d "${prefix}/logs" "${prefix}/client_body_temp" "${prefix}/proxy_temp" "${prefix}/fastcgi_temp" "${prefix}/uwsgi_temp" "${prefix}/scgi_temp"
openssl req -x509 -newkey rsa:2048 -nodes -keyout "${temp_dir}/private.key" -out "${temp_dir}/fullchain.pem" \
    -subj "/CN=api.validation.example" -days 1 >/dev/null 2>&1

nginx_config_test() {
    local source="$1"
    local name="$2"
    local site="${temp_dir}/${name}-site.conf"
    local config="${prefix}/${name}.conf"
    sed \
        -e 's/api\.example\.com/api.validation.example/g' \
        -e "s|/etc/letsencrypt/live/api.validation.example/fullchain.pem|${temp_dir}/fullchain.pem|g" \
        -e "s|/etc/letsencrypt/live/api.validation.example/privkey.pem|${temp_dir}/private.key|g" \
        "${source}" > "${site}"
    {
        printf 'pid %s/nginx.pid;\nerror_log stderr notice;\n' "${prefix}"
        printf 'events { worker_connections 64; }\nhttp { include %s; }\n' "${site}"
    } > "${config}"
    nginx -t -p "${prefix}/" -c "${config}"
}

nginx_config_test "${script_dir}/nginx-bootstrap.conf.example" bootstrap
nginx_config_test "${script_dir}/nginx-backend.conf.example" backend

if ! getent group brintellio >/dev/null 2>&1; then
    groupadd --system brintellio
fi
if ! id -u brintellio >/dev/null 2>&1; then
    useradd --system --gid brintellio --home-dir /opt/brintellio --shell /usr/sbin/nologin brintellio
fi
install -d /opt/brintellio/current /etc/brintellio
touch /etc/brintellio/backend.env
systemd-analyze verify "${script_dir}/brintellio-backend.service"
