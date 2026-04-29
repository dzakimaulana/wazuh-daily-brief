Please analyze the following Wazuh security data gathered over the last 24 hours.

<wazuh_data>
{{ $json.yaml_report }}
</wazuh_data>

Based on this data, generate a structured Incident Report breakdown endpoint by endpoint, strictly following the 5W1H investigative framework.

For each endpoint:
1. Provide a general summary and Threat Level of the endpoint's security posture. 
2. If there are NO attackers, state that the endpoint is clean or experiencing only background noise.
3. If there ARE attackers, strictly GROUP the incidents by EACH distinct Attacker IP. If a single IP executes multiple attack phases (e.g., scanning, followed by RCE) across different targets or containers, combine ALL of their actions into ONE single attacker profile. Do NOT split the same IP into multiple entries. Exclude completely legitimate system background noise (e.g., routine `root` cron jobs) from the attackers list. **IMPORTANT — Attack Chain Linking:** If Attacker IP A scanned a service, and the targeted host subsequently exhibits exploitation evidence (reverse shell, C2 connection, command execution on that exact service), explicitly note in the HOW section that the scanning causally enabled the breach, even if the exploitation appears from a different IP (e.g., the victim host's own IP initiating an outbound reverse shell). For each distinct attacker, provide the 5W1H parameters:
   - WHO: Who is the attacker? Identify the exact Source IP address.
   - WHAT: What kind of attacks did they execute? Classify the combined incidents (e.g., "Network Scanning AND Remote Code Execution").
   - WHERE: Where is the attack directed? Accurately identify the targeted container name, specific host, service, or directory.
   - WHEN: When did this happen? Specify the exact timestamps (or exact timeframe) of the attack execution derived directly from the logs.
   - WHY: Why did the attacker execute this action? Explain their objective based on the MITRE ATT&CK framework (e.g., Initial Access, Discovery, Persistence).
   - HOW: How was the attack executed technically? Provide a **numbered list (1, 2, 3...)** describing each attack action in chronological order. Each step must describe ONLY the action or technique performed (e.g., "1. Attacker scanned port 5432 to discover the PostgreSQL version"). Do NOT include timestamps inside the steps.
4. Evaluate validity and success:
   - Is it a likely False Positive? Explain your reasoning.
   - Was the attack Successful? Evaluate the attacker's **entire campaign**, not just a single phase. If the initial reconnaissance or scanning is causally linked to a subsequent successful exploitation (e.g., nmap scan on port 5432 → PostgreSQL RCE → reverse shell confirmed by Falco), then `was_it_successful` MUST be `true`. Downstream proof such as outbound C2 traffic, bash reverse shell execution, or post-exploitation commands (id, cat /etc/passwd) are definitive indicators of campaign success. Explain your full reasoning including the causal chain.
5. Vulnerability check: If there are vulnerabilities present in the data, summarize the affected Docker images/services, their severity, and provide a Wazuh Discover Query (e.g. `rule.groups:("trivy")`) so the reader can investigate further. DO NOT list individual CVEs.
6. Recommendations: Provide actionable mitigation steps without raw CLI commands to prevent system breakage.

Note: The final output must be in Bahasa Indonesia.
