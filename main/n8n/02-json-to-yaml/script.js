// Get the Elasticsearch aggregations from the previous node
const aggregations = $input.first().json.aggregations;

// If there are no assets/alerts, return an empty message
if (!aggregations || !aggregations.assets || !aggregations.assets.buckets || aggregations.assets.buckets.length === 0) {
    return [{ json: { yaml_report: "No alerts found in the last 24 hours." } }];
}

let yamlOutput = "";

aggregations.assets.buckets.forEach(agentBucket => {
    const agentName = agentBucket.key[1] || agentBucket.key[0] || "Unknown Agent";
    const agentId = agentBucket.key[0] || "Unknown ID";

    yamlOutput += `agent: ${agentName} (ID: ${agentId})\n`;

    // Helper: extract MITRE context from a Wazuh rule object
    const getMitreContext = (rule) => {
        if (rule?.mitre?.tactic && rule?.mitre?.id) {
            return `${rule.mitre.tactic[0]} (${rule.mitre.id[0]})`;
        }
        return "";
    };

    // Helper: extract GeoIP context (if Indexer enriches IPs)
    const getGeoIpContext = (data) => {
        if (data?.srcgeoip?.country_name) {
            let geoInfo = data.srcgeoip.country_name;
            if (data.srcgeoip.city_name) geoInfo = `${data.srcgeoip.city_name}, ${geoInfo}`;
            return geoInfo;
        }
        return "";
    };

    // Helper: safely get event count (prefers explicit count agg, falls back to doc_count)
    const getCount = (bucket) => bucket.count?.value ?? bucket.doc_count ?? 0;

    // ============================================================
    // 1. SURICATA ATTACKS
    // Stream: suricata_attacks → unique_src_ips → unique_network_flows
    // Key fields: key[0]=rule.description, key[1]=dest_ip, key[2]=dest_port
    // ============================================================
    const suricataIpBuckets = (agentBucket.suricata_attacks?.unique_src_ips?.buckets || []).slice(0, 10);
    if (suricataIpBuckets.length > 0) {
        yamlOutput += `  suricata_attacks:\n`;
        suricataIpBuckets.forEach(srcIpBucket => {
            yamlOutput += `    - source_ip: ${srcIpBucket.key}\n`;

            // Extract GeoIP from first flow sample
            const firstFlow = srcIpBucket.unique_network_flows?.buckets?.[0];
            if (firstFlow?.sample?.hits?.hits?.length > 0) {
                const geoStr = getGeoIpContext(firstFlow.sample.hits.hits[0]._source.data);
                if (geoStr) yamlOutput += `      source_geo: "${geoStr}"\n`;
            }

            yamlOutput += `      total_flows: ${srcIpBucket.doc_count}\n`;

            const flows = (srcIpBucket.unique_network_flows?.buckets || []).slice(0, 15);
            if (flows.length > 0) {
                yamlOutput += `      events:\n`;
                flows.forEach(flow => {
                    yamlOutput += `        - rule_description: "${flow.key[0]}"\n`;
                    yamlOutput += `          dest_ip: ${flow.key[1]}\n`;
                    yamlOutput += `          dest_port: ${flow.key[2]}\n`;

                    if (flow.sample?.hits?.hits?.length > 0) {
                        const sampleSource = flow.sample.hits.hits[0]._source;
                        const mitreStr = getMitreContext(sampleSource.rule);
                        if (mitreStr) yamlOutput += `          mitre_attack: "${mitreStr}"\n`;
                        if (sampleSource.data?.http?.url) {
                            yamlOutput += `          http_url: "${sampleSource.data.http.url}"\n`;
                        }
                        if (Array.isArray(sampleSource.data?.alert?.metadata?.cve) && sampleSource.data.alert.metadata.cve.length > 0) {
                            yamlOutput += `          cve_reference: "${sampleSource.data.alert.metadata.cve.join(", ")}"\n`;
                        }
                    }

                    yamlOutput += `          count: ${getCount(flow)}\n`;
                    yamlOutput += `          first_seen: ${flow.start?.value_as_string || "Unknown"}\n`;
                    yamlOutput += `          last_seen: ${flow.end?.value_as_string || "Unknown"}\n`;
                });
            }
        });
    }

    // ============================================================
    // 2. TRIVY VULNERABILITIES
    // Stream: trivy_vulnerabilities → unique_images → unique_vulnerabilities
    // Key fields: key[0]=vulnerability_id, key[1]=pkg_name, key[2]=severity
    // New fields in sample: cvss_score (direct), fixed_version
    // ============================================================
    const vulnerabilityBuckets = agentBucket.trivy_vulnerabilities?.unique_images?.buckets || [];
    if (vulnerabilityBuckets.length > 0) {
        yamlOutput += `  vulnerabilities:\n`;
        vulnerabilityBuckets.forEach(imageBucket => {
            const targetName = imageBucket.key === "Unknown Image" ? "Host Package" : imageBucket.key;
            yamlOutput += `    - target: "${targetName}"\n`;
            yamlOutput += `      total_vulnerabilities: ${imageBucket.doc_count}\n`;

            const vulns = imageBucket.unique_vulnerabilities?.buckets || [];
            if (vulns.length > 0) {
                yamlOutput += `      cves:\n`;

                const maxVulns = 10;
                const topVulns = vulns.slice(0, maxVulns);
                const omittedCount = vulns.length - topVulns.length;

                topVulns.forEach(vuln => {
                    // key = [vulnerability_id, pkg_name, severity]
                    const vulnerabilityId = vuln.key[0];
                    const packageName = vuln.key[1] || "Unknown Package";
                    const severity = vuln.key[2] || "UNKNOWN";

                    let title = "Unknown Title";
                    let installedVersion = "Unknown";
                    let fixedVersion = "No fix available";
                    let cvssScore = "";

                    if (vuln.sample?.hits?.hits?.length > 0) {
                        const d = vuln.sample.hits.hits[0]._source.data;
                        title = d?.title || "Unknown Title";
                        installedVersion = d?.installed_version || "Unknown";
                        fixedVersion = d?.fixed_version || "No fix available";
                        if (d?.cvss_score != null) cvssScore = ` (CVSS: ${d.cvss_score})`;
                    }

                    yamlOutput += `        - vulnerability_id: "${vulnerabilityId}"\n`;
                    yamlOutput += `          package: "${packageName}"\n`;
                    yamlOutput += `          installed_version: "${installedVersion}"\n`;
                    yamlOutput += `          fixed_version: "${fixedVersion}"\n`;
                    yamlOutput += `          severity: "${severity}${cvssScore}"\n`;
                    yamlOutput += `          description: "${title}"\n`;
                    yamlOutput += `          count: ${getCount(vuln)}\n`;
                    yamlOutput += `          first_seen: ${vuln.start?.value_as_string || "Unknown"}\n`;
                    yamlOutput += `          last_seen: ${vuln.end?.value_as_string || "Unknown"}\n`;
                });

                if (omittedCount > 0) {
                    yamlOutput += `        - note: "+ ${omittedCount} more vulnerabilities omitted to save AI tokens."\n`;
                }
            }
        });
    }

    // ============================================================
    // 3. FALCO — CONTAINER BEHAVIOR (rule 100207)
    // Stream: falco_alerts → falco_container → unique_containers → unique_commands
    // Key fields: container.key=container.name
    //             command.key[0]=user.name, command.key[1]=proc.cmdline
    // ============================================================
    const falcoContainerBuckets = (agentBucket.falco_alerts?.falco_container?.unique_containers?.buckets || []).slice(0, 20);
    if (falcoContainerBuckets.length > 0) {
        yamlOutput += `  falco_container:\n`;
        falcoContainerBuckets.forEach(container => {
            const containerName = container.key || "Unknown Container";
            yamlOutput += `    - container_name: "${containerName}"\n`;
            yamlOutput += `      total_commands: ${container.doc_count}\n`;

            const commands = (container.unique_commands?.buckets || []).slice(0, 20);
            if (commands.length > 0) {
                yamlOutput += `      commands:\n`;
                commands.forEach(cmd => {
                    // key = [user.name, proc.cmdline]
                    const user = cmd.key[0] || "Unknown User";
                    const cmdline = cmd.key[1] || "Unknown Command";

                    let mitreStr = "";
                    if (cmd.sample?.hits?.hits?.length > 0) {
                        mitreStr = getMitreContext(cmd.sample.hits.hits[0]._source.rule);
                    }

                    yamlOutput += `        - user: "${user}"\n`;
                    yamlOutput += `          command: "${cmdline}"\n`;
                    if (mitreStr) yamlOutput += `          mitre_attack: "${mitreStr}"\n`;
                    yamlOutput += `          count: ${getCount(cmd)}\n`;
                    yamlOutput += `          first_seen: ${cmd.start?.value_as_string || "Unknown"}\n`;
                    yamlOutput += `          last_seen: ${cmd.end?.value_as_string || "Unknown"}\n`;
                });
            }
        });
    }

    // ============================================================
    // 4. FALCO — HOST BEHAVIOR (rule 100208)
    // Stream: falco_alerts → falco_host → unique_sessions → unique_commands
    // Key fields: session.key=user.name
    //             command.key[0]=proc.cmdline, command.key[1]=proc.pname
    // Note: loginuid from sample confirms interactive session (>= 0 = human, -1 = daemon)
    // ============================================================
    const falcoHostBuckets = (agentBucket.falco_alerts?.falco_host?.unique_sessions?.buckets || []).slice(0, 10);
    if (falcoHostBuckets.length > 0) {
        yamlOutput += `  falco_host:\n`;
        falcoHostBuckets.forEach(session => {
            const userName = session.key || "Unknown User";
            yamlOutput += `    - user: "${userName}"\n`;
            yamlOutput += `      total_commands: ${session.doc_count}\n`;

            const commands = (session.unique_commands?.buckets || []).slice(0, 20);
            if (commands.length > 0) {
                yamlOutput += `      commands:\n`;
                commands.forEach(cmd => {
                    // key = [proc.cmdline, proc.pname]
                    const cmdline = cmd.key[0] || "Unknown Command";
                    const parent = cmd.key[1] || "Unknown Parent";

                    let mitreStr = "";
                    let loginuid = "";
                    if (cmd.sample?.hits?.hits?.length > 0) {
                        const sampleSource = cmd.sample.hits.hits[0]._source;
                        mitreStr = getMitreContext(sampleSource.rule);
                        const uid = sampleSource.data?.output_fields?.user?.loginuid;
                        if (uid != null) loginuid = String(uid);
                    }

                    yamlOutput += `        - command: "${cmdline}"\n`;
                    yamlOutput += `          parent: "${parent}"\n`;
                    if (loginuid) yamlOutput += `          loginuid: "${loginuid}"\n`;
                    if (mitreStr) yamlOutput += `          mitre_attack: "${mitreStr}"\n`;
                    yamlOutput += `          count: ${getCount(cmd)}\n`;
                    yamlOutput += `          first_seen: ${cmd.start?.value_as_string || "Unknown"}\n`;
                    yamlOutput += `          last_seen: ${cmd.end?.value_as_string || "Unknown"}\n`;
                });
            }
        });
    }

    // ============================================================
    // 5. OTHER ALERTS (catch-all: FIM, Authentication, etc.)
    // Stream: other_alerts → unique_behaviors (grouped by rule.id)
    // ============================================================
    const otherBuckets = (agentBucket.other_alerts?.unique_behaviors?.buckets || []).slice(0, 20);
    if (otherBuckets.length > 0) {
        yamlOutput += `  other_alerts:\n`;
        otherBuckets.forEach(behavior => {
            let desc = "Unknown Rule";
            let ruleId = "Unknown ID";
            let mitreStr = "";

            if (behavior.sample?.hits?.hits?.length > 0) {
                const sampleSource = behavior.sample.hits.hits[0]._source;
                desc = sampleSource.rule.description;
                ruleId = sampleSource.rule.id;
                mitreStr = getMitreContext(sampleSource.rule);
            }

            yamlOutput += `    - rule_id: ${ruleId}\n`;
            yamlOutput += `      rule_description: "${desc}"\n`;
            if (mitreStr) yamlOutput += `      mitre_attack: "${mitreStr}"\n`;
            yamlOutput += `      count: ${getCount(behavior)}\n`;
            yamlOutput += `      first_seen: ${behavior.start?.value_as_string || "Unknown"}\n`;
            yamlOutput += `      last_seen: ${behavior.end?.value_as_string || "Unknown"}\n`;
        });
    }

    yamlOutput += `\n`;
});

return [{
    json: {
        yaml_report: yamlOutput
    }
}];
