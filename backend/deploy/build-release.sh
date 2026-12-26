#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
backend_root="$(cd -- "${script_dir}/.." && pwd)"
runtime_platform="$(node -p '`${process.platform}-${process.arch}`')"
if [[ "${runtime_platform}" != "linux-x64" ]]; then
    echo "Build release artifacts on Linux x64; found ${runtime_platform}." >&2
    exit 1
fi
node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "${node_major}" != "24" ]]; then
    echo "Build release artifacts on Linux with Node.js 24.x; found $(node --version)." >&2
    exit 1
fi

release_id="${1:-$(git -C "${backend_root}" rev-parse --short=12 HEAD)-$(date -u +%Y%m%d%H%M%S)}"
if [[ ! "${release_id}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$ ]]; then
    echo "Invalid release ID." >&2
    exit 1
fi
artifact_dir="${ARTIFACT_DIR:-${backend_root}/artifacts}"

for script in "${script_dir}"/*.sh; do
    bash -n "${script}"
done
cd "${backend_root}"
npm ci
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build

# Package Linux-compatible production dependencies with the compiled release.
npm ci --omit=dev
staging_dir="$(mktemp -d)"
smoke_log="${staging_dir}/server.log"
smoke_pid=""
cleanup() {
    if [[ -n "${smoke_pid}" ]]; then
        kill -TERM "${smoke_pid}" 2>/dev/null || true
        wait "${smoke_pid}" 2>/dev/null || true
    fi
    rm -rf -- "${staging_dir}"
}
trap cleanup EXIT
cp -a dist node_modules package.json package-lock.json "${staging_dir}/"
printf 'release=%s\nbuilt_at=%s\nnode=%s\n' "${release_id}" "$(date -u +%FT%TZ)" "$(node --version)" > "${staging_dir}/.release-manifest"

smoke_port=$((30000 + RANDOM % 20000))
(
    cd "${staging_dir}"
    NODE_ENV=production \
    HOST=127.0.0.1 \
    PORT="${smoke_port}" \
    LOG_LEVEL=silent \
    FRONTEND_ORIGINS=https://brintellio.me \
    SUPABASE_URL=https://smoke-test.supabase.co \
    SUPABASE_PUBLISHABLE_KEY=smoke-test-publishable-key \
    SUPABASE_SECRET_KEY=smoke-test-secret-key \
    STORAGE_UPLOAD_SIGNING_SECRET=0123456789abcdef0123456789abcdef \
    exec node dist/server.js
) >"${smoke_log}" 2>&1 &
smoke_pid=$!
ready=0
for attempt in $(seq 1 30); do
    if smoke_response="$(curl --fail --silent --max-time 2 "http://127.0.0.1:${smoke_port}/health/ready")" \
        && [[ "${smoke_response}" == '{"status":"ok"}' ]]; then
        ready=1
        break
    fi
    if ! kill -0 "${smoke_pid}" 2>/dev/null; then
        break
    fi
    sleep 1
done
if [[ "${ready}" != "1" ]]; then
    echo "Compiled production server did not become ready on Linux." >&2
    cat "${smoke_log}" >&2
    exit 1
fi
kill -TERM "${smoke_pid}"
wait "${smoke_pid}" || true
smoke_pid=""
rm -f -- "${smoke_log}"

mkdir -p "${artifact_dir}"
artifact_name="brintellio-backend-${release_id}.tar.gz"
tar -czf "${artifact_dir}/${artifact_name}" -C "${staging_dir}" .
ops_artifact_name="brintellio-backend-ops-${release_id}.tar.gz"
tar -czf "${artifact_dir}/${ops_artifact_name}" -C "${backend_root}" deploy
(
    cd "${artifact_dir}"
    sha256sum "${artifact_name}" > "${artifact_name}.sha256"
    sha256sum "${ops_artifact_name}" > "${ops_artifact_name}.sha256"
)
echo "Release artifact: ${artifact_dir}/${artifact_name}"
echo "Operations artifact: ${artifact_dir}/${ops_artifact_name}"
