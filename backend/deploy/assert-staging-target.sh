#!/usr/bin/env bash
set -Eeuo pipefail

: "${AZURE_RESOURCE_GROUP:?Set the protected staging resource group.}"
: "${AZURE_VM_NAME:?Set the protected staging VM name.}"
: "${AZURE_STORAGE_RESOURCE_GROUP:?Set the protected artifact storage resource group.}"
: "${AZURE_STORAGE_ACCOUNT:?Set the private staging artifact storage account.}"
: "${AZURE_STORAGE_CONTAINER:?Set the private staging artifact container.}"
: "${STAGING_KEY_VAULT_RESOURCE_GROUP:?Set the staging Key Vault resource group.}"
: "${STAGING_KEY_VAULT_URL:?Set the staging Key Vault URL.}"
: "${STAGING_BACKEND_FQDN:?Set the approved staging backend FQDN.}"

if [[ ! "${STAGING_BACKEND_FQDN}" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]]; then
    echo "Invalid staging backend FQDN." >&2
    exit 1
fi
if [[ ! "${AZURE_STORAGE_ACCOUNT}" =~ ^[a-z0-9]{3,24}$ || ! "${AZURE_STORAGE_CONTAINER}" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]]; then
    echo "Invalid Azure Storage account or container name." >&2
    exit 1
fi

vm_json="$(az vm show --resource-group "${AZURE_RESOURCE_GROUP}" --name "${AZURE_VM_NAME}" --output json)"
if ! jq -e '.tags.environment == "staging" and .tags.application == "brintellio-backend" and .tags.deploymentApproved == "true"' <<<"${vm_json}" >/dev/null; then
    echo "Target VM is not explicitly tagged as an approved Brintellio staging host." >&2
    exit 1
fi
if ! jq -e '(.identity.type // "") | contains("SystemAssigned")' <<<"${vm_json}" >/dev/null; then
    echo "Target VM must have a system-assigned managed identity for private artifact download." >&2
    exit 1
fi
vm_principal_id="$(jq -er '.identity.principalId' <<<"${vm_json}")"

if [[ ! "${STAGING_KEY_VAULT_URL}" =~ ^https://([A-Za-z0-9-]+)\.vault\.azure\.net$ ]]; then
    echo "Staging Key Vault URL must be an exact Azure Key Vault HTTPS origin." >&2
    exit 1
fi
vault_name="${BASH_REMATCH[1]}"
vault_json="$(az keyvault show --resource-group "${STAGING_KEY_VAULT_RESOURCE_GROUP}" --name "${vault_name}" --output json)"
vault_id="$(jq -er '.id' <<<"${vault_json}")"
if ! jq -e '.tags.environment == "staging" and .tags.application == "brintellio-backend" and .properties.enableRbacAuthorization == true' <<<"${vault_json}" >/dev/null; then
    echo "Staging Key Vault must be tagged for this backend and use Azure RBAC." >&2
    exit 1
fi
key_vault_roles="$(az role assignment list --assignee-object-id "${vm_principal_id}" --scope "${vault_id}" --include-inherited --all --output json)"
if ! jq -e --arg scope "${vault_id}" 'any(.[]; .roleDefinitionName == "Key Vault Secrets User" and ((.scope // "" | ascii_downcase) == ($scope | ascii_downcase)))' <<<"${key_vault_roles}" >/dev/null; then
    echo "Staging VM identity requires Key Vault Secrets User directly on the tagged staging vault." >&2
    exit 1
fi

power_state="$(az vm get-instance-view --resource-group "${AZURE_RESOURCE_GROUP}" --name "${AZURE_VM_NAME}" --query "instanceView.statuses[?starts_with(code, 'PowerState/')].code | [0]" --output tsv)"
if [[ "${power_state}" != "PowerState/running" ]]; then
    echo "Staging VM is not running." >&2
    exit 1
fi

public_ip="$(az vm list-ip-addresses --resource-group "${AZURE_RESOURCE_GROUP}" --name "${AZURE_VM_NAME}" --query "[0].virtualMachine.network.publicIpAddresses[0].ipAddress" --output tsv)"
if [[ -z "${public_ip}" || "${public_ip}" == "None" ]]; then
    echo "Staging VM has no public IP for the configured external HTTPS smoke test." >&2
    exit 1
fi
resolved_ips="$(getent ahostsv4 "${STAGING_BACKEND_FQDN}" | awk '{print $1}' | sort -u || true)"
if ! grep --fixed-strings --line-regexp --quiet "${public_ip}" <<<"${resolved_ips}"; then
    echo "Staging backend FQDN does not resolve directly to the approved VM public IP." >&2
    exit 1
fi

mapfile -t nic_ids < <(az vm nic list --resource-group "${AZURE_RESOURCE_GROUP}" --vm-name "${AZURE_VM_NAME}" --query "[].id" --output tsv)
if [[ "${#nic_ids[@]}" -eq 0 ]]; then
    echo "Target VM has no network interface." >&2
    exit 1
fi

declare -A nsg_ids=()
for nic_id in "${nic_ids[@]}"; do
    nic_json="$(az network nic show --ids "${nic_id}" --output json)"
    nsg_id="$(jq -r '.networkSecurityGroup.id // empty' <<<"${nic_json}")"
    if [[ -n "${nsg_id}" ]]; then
        nsg_ids["${nsg_id}"]=1
    fi
    while IFS= read -r subnet_id; do
        [[ -n "${subnet_id}" ]] || continue
        subnet_nsg="$(az network vnet subnet show --ids "${subnet_id}" --query "networkSecurityGroup.id" --output tsv)"
        if [[ -n "${subnet_nsg}" && "${subnet_nsg}" != "None" ]]; then
            nsg_ids["${subnet_nsg}"]=1
        fi
    done < <(jq -r '.ipConfigurations[]?.subnet.id // empty' <<<"${nic_json}")
done

if [[ "${#nsg_ids[@]}" -eq 0 ]]; then
    echo "Staging VM requires an explicit NIC or subnet NSG." >&2
    exit 1
fi

for nsg_id in "${!nsg_ids[@]}"; do
    rules="$(az network nsg show --ids "${nsg_id}" --query "securityRules" --output json)"
    unsafe_rules="$(jq -r '
        def public_source:
            ([.sourceAddressPrefix // empty] + (.sourceAddressPrefixes // []))
            | any(.[]; . == "*" or . == "Internet" or . == "0.0.0.0/0");
        def contains_port($target):
            ([.destinationPortRange // empty] + (.destinationPortRanges // []))
            | any(.[];
                . == "*" or . == $target or
                (test("^[0-9]+-[0-9]+$") and
                    ((split("-")[0] | tonumber) <= ($target | tonumber)) and
                    ((split("-")[1] | tonumber) >= ($target | tonumber))));
        [.[] | select(
            .direction == "Inbound" and .access == "Allow" and public_source and
            (contains_port("22") or contains_port("2202") or contains_port("3000"))
        ) | .name] | .[]
    ' <<<"${rules}")"
    if [[ -n "${unsafe_rules}" ]]; then
        echo "Staging NSG has public management/Node ingress rules: ${unsafe_rules//$'\n'/, }." >&2
        exit 1
    fi
done

storage_json="$(az storage account show --resource-group "${AZURE_STORAGE_RESOURCE_GROUP}" --name "${AZURE_STORAGE_ACCOUNT}" --output json)"
if ! jq -e '.supportsHttpsTrafficOnly == true and .allowBlobPublicAccess != true' <<<"${storage_json}" >/dev/null; then
    echo "Artifact storage must require HTTPS and disallow anonymous blob access." >&2
    exit 1
fi
container_json="$(az storage container show --account-name "${AZURE_STORAGE_ACCOUNT}" --name "${AZURE_STORAGE_CONTAINER}" --auth-mode login --output json)"
if ! jq -e '(.properties.publicAccess // "None") == "None"' <<<"${container_json}" >/dev/null; then
    echo "Artifact storage container must remain private." >&2
    exit 1
fi

echo "Staging target checks passed for ${AZURE_VM_NAME} (${STAGING_BACKEND_FQDN}); no resource was changed."
