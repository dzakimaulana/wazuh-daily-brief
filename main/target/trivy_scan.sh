#!/bin/bash

images=$(docker ps --format "{{.Image}}" | sort -u)

if [ -z "$images" ]; then
    exit 0
fi

current_time=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

for image in $images; do
    scan_result=$(trivy image \
        --format json \
        --quiet \
        --no-progress \
        --scanners vuln \
        --severity HIGH,CRITICAL \
        --ignore-unfixed \
        "$image")
    
    if [ $? -eq 0 ]; then
        echo "$scan_result" | jq -c --arg img "$image" --arg time "$current_time" \
        '.Results[]? | .Vulnerabilities[]? | {
            timestamp: $time,
            integration: "trivy",
            image: $img,
            pkg_name: .PkgName,
            installed_version: .InstalledVersion,
            vulnerability_id: .VulnerabilityID,
            severity: .Severity,
            title: .Title,
            fixed_version: (.FixedVersion // "no-fix-available"),
            cvss_score: (.CVSS // {} | to_entries | map(.value.V3Score // .value.V2Score // 0) | max // 0)
        }'
    fi
done