#!/usr/bin/env bash
set -Eeuo pipefail

: "${STAGING_STORAGE_ACCOUNT:?Staging artifact storage account is required.}"
: "${STAGING_STORAGE_CONTAINER:?Staging artifact storage container is required.}"
: "${STAGING_BLOB_PREFIX:?Staging artifact prefix is required.}"
: "${STAGING_RELEASE_ID:?Release ID is required.}"
: "${STAGING_SUPABASE_URL:?Expected staging Supabase URL is required.}"
: "${STAGING_FRONTEND_ORIGIN:?Expected staging frontend origin is required.}"
: "${STAGING_KEY_VAULT_URL:?Expected staging Key Vault URL is required.}"

if [[ "${EUID}" -ne 0 ]]; then
    echo "Azure Run Command must run this deployment as root." >&2
    exit 1
fi
if [[ ! "${STAGING_STORAGE_ACCOUNT}" =~ ^[a-z0-9]{3,24}$ || ! "${STAGING_STORAGE_CONTAINER}" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]]; then
    echo "Invalid staging artifact storage coordinates." >&2
    exit 1
fi
if [[ ! "${STAGING_BLOB_PREFIX}" =~ ^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$ || ! "${STAGING_RELEASE_ID}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$ ]]; then
    echo "Invalid staging blob prefix or release ID." >&2
    exit 1
fi
if [[ "$(node -p 'process.versions.node.split(".")[0]')" != "24" ]]; then
    echo "The staging VM must run Node.js 24.x." >&2
    exit 1
fi
runtime_file=/etc/brintellio/backend.runtime
if [[ ! -f "${runtime_file}" || -L "${runtime_file}" || "$(stat -c '%u' "${runtime_file}")" != "0" ]]; then
    echo "A root-owned backend runtime configuration must be installed before deployment." >&2
    exit 1
fi
read_env_value() {
    local file="$1" key="$2" value
    value="$(awk -v key="${key}" '
        index($0, key "=") == 1 { value = substr($0, length(key) + 2); count++ }
        END { if (count != 1) exit 1; print value }
    ' "${file}")" || {
        echo "Backend runtime config must define ${key} exactly once." >&2
        exit 1
    }
    if [[ "${value}" == \"*\" || "${value}" == \'*\' ]]; then
        value="${value:1:${#value}-2}"
    fi
    printf '%s' "${value}"
}
configured_key_vault_url="$(read_env_value "${runtime_file}" KEY_VAULT_URL)"
configured_supabase_url="$(read_env_value "${runtime_file}" SUPABASE_URL_EXPECTED)"
configured_frontend_origins="$(read_env_value "${runtime_file}" FRONTEND_ORIGINS)"
configured_node_env="$(read_env_value "${runtime_file}" NODE_ENV)"
configured_host="$(read_env_value "${runtime_file}" HOST)"
configured_port="$(read_env_value "${runtime_file}" PORT)"
if [[ "${configured_key_vault_url}" != "${STAGING_KEY_VAULT_URL}" \
    || "${configured_supabase_url}" != "${STAGING_SUPABASE_URL}" \
    || "${configured_frontend_origins}" != "${STAGING_FRONTEND_ORIGIN}" \
    || "${configured_node_env}" != "production" \
    || "${configured_host}" != "127.0.0.1" \
    || "${configured_port}" != "3000" ]]; then
    echo "VM runtime config does not match the protected staging Key Vault, Supabase project, frontend origin, and service binding." >&2
    exit 1
fi
if [[ -e "/opt/brintellio/releases/release-${STAGING_RELEASE_ID}" || -L "/opt/brintellio/releases/release-${STAGING_RELEASE_ID}" ]]; then
    echo "Release already exists; refusing to replace an immutable release." >&2
    exit 1
fi

work_dir="$(mktemp -d -m 0700)"
curl_config="${work_dir}/curl.conf"
cleanup() {
    rm -rf -- "${work_dir}"
}
trap cleanup EXIT

token_response="$(curl --fail --silent --show-error --connect-timeout 2 --max-time 5 \
    --header 'Metadata: true' \
    'http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fstorage.azure.com%2F')"
storage_token="$(printf '%s' "${token_response}" | node -e 'let value="";process.stdin.on("data",chunk=>value+=chunk);process.stdin.on("end",()=>process.stdout.write(JSON.parse(value).access_token||""))')"
unset token_response
if [[ ! "${storage_token}" =~ ^[A-Za-z0-9._-]+$ ]]; then
    echo "VM managed identity did not return a valid storage token." >&2
    exit 1
fi
umask 077
printf 'header = "Authorization: Bearer %s"\nheader = "x-ms-version: 2023-11-03"\n' "${storage_token}" > "${curl_config}"
unset storage_token

release_archive="brintellio-backend-${STAGING_RELEASE_ID}.tar.gz"
ops_archive="brintellio-backend-ops-${STAGING_RELEASE_ID}.tar.gz"
blob_base="https://${STAGING_STORAGE_ACCOUNT}.blob.core.windows.net/${STAGING_STORAGE_CONTAINER}/${STAGING_BLOB_PREFIX}"
download_blob() {
    local name="$1"
    local output="$2"
    curl --fail --silent --show-error --connect-timeout 10 --max-time 60 --retry 2 \
        --config "${curl_config}" \
        --header "x-ms-date: $(date -u '+%a, %d %b %Y %H:%M:%S GMT')" \
        "${blob_base}/${name}" --output "${output}"
}

for name in "${release_archive}" "${release_archive}.sha256" "${ops_archive}" "${ops_archive}.sha256"; do
    download_blob "${name}" "${work_dir}/${name}"
done
(cd "${work_dir}" && sha256sum --check "${release_archive}.sha256" "${ops_archive}.sha256")

manifest_release="$(tar -xOzf "${work_dir}/${release_archive}" ./.release-manifest | sed -n 's/^release=//p')"
if [[ "${manifest_release}" != "${STAGING_RELEASE_ID}" ]]; then
    echo "Release archive manifest does not match the approved release ID." >&2
    exit 1
fi
if tar -tzf "${work_dir}/${ops_archive}" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
    echo "Operations archive contains an unsafe path." >&2
    exit 1
fi

mkdir "${work_dir}/operations"
tar -xzf "${work_dir}/${ops_archive}" --no-same-owner -C "${work_dir}/operations"
if [[ ! -f "${work_dir}/operations/deploy/install-service.sh" || ! -f "${work_dir}/operations/deploy/deploy-release.sh" || ! -f "${work_dir}/operations/deploy/rollback-release.sh" ]]; then
    echo "Operations archive is missing required release scripts." >&2
    exit 1
fi
bash "${work_dir}/operations/deploy/install-service.sh"

ops_release="/opt/brintellio/ops/releases/${STAGING_RELEASE_ID}"
install -d -o root -g brintellio -m 0750 "${ops_release}"
cp -a "${work_dir}/operations/deploy" "${ops_release}/"
chown -R root:brintellio "${ops_release}"
find "${ops_release}" -type d -exec chmod 0750 {} +
find "${ops_release}" -type f ! -perm /111 -exec chmod 0640 {} +
find "${ops_release}" -type f -perm /111 -exec chmod 0750 {} +

bash "${ops_release}/deploy/deploy-release.sh" "${work_dir}/${release_archive}" "${STAGING_RELEASE_ID}"
echo "BRINTELLIO_DEPLOY_OK:${STAGING_RELEASE_ID}"
