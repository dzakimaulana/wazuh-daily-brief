# Elasticsearch Alert Strategy

This document outlines the strategy for retrieving alerts from Wazuh / Elasticsearch for AI-based report generation in our n8n workflow.

## The Strategy: Building the Complete Attack Chain

To generate highly accurate and contextual incident reports, the AI needs visibility across the entire attack lifecycle (similar to the MITRE ATT&CK framework). Instead of fetching all alerts indiscriminately, we specifically target five primary categories:

1. **Suricata (Network Visibility):**
   - **Phase:** Delivery & Command/Control
   - **Why:** Detects network scans, malware drops over the wire, remote code execution attempts, and compromised servers phoning home. It tells us *"Who is talking to whom, on what port, and what are they saying?"*

2. **Falco — Container Behavior (rule 100207):**
   - **Phase:** Execution (Container)
   - **Why:** Catches malicious commands, suspicious process spawns, or reverse shells executed inside Docker containers. Grouping by `container.name` allows the AI to pinpoint exactly which service was compromised.

3. **Falco — Host Behavior (rule 100208):**
   - **Phase:** Execution (Host OS)
   - **Why:** Audits interactive sessions on the host OS. Only captures processes from real login sessions (SSH, console) by filtering `user.loginuid != -1`. Groups by `user.name` (session owner) and `proc.pname` (parent process) to give the AI the full execution chain context — distinguishing a legitimate admin action from an attacker's command.

4. **Vulnerability Detection (Trivy):**
   - **Phase:** Context
   - **Why:** Doesn't detect an active attack, but explains *why* an attack might succeed (e.g., an unpatched HIGH/CRITICAL vulnerability in a container image gives critical context for an exploitation attempt). Grouped by image → vulnerability ID → package to eliminate duplicate alerts from periodic scans.

5. **Everything Else (Catch-All):**
   - **Phase:** Various (FIM, Authentication, etc.)
   - **Why:** For residual Wazuh-native alerts (File Integrity Monitoring, authentication events) that don't belong to the above categories. A simple `rule.id` grouping ensures no crucial alert type is accidentally dropped.

## The Elasticsearch Query

The following query uses a multi-tiered aggregation to dynamically group these alerts based on their type, ensuring the lowest possible data payload while retaining 100% of the context the AI requires.

> **See file:** `query.json`
> *Note: Open this file and use `Ctrl + A` to copy the Elasticsearch query payload easily.*

### Overview

The query solves a critical problem: **How do we summarize thousands of alerts without losing the specific context of distinct attacks?**

If we only group by `rule.id`, Elasticsearch bundles attacks from different sources against different targets into the same bucket. If instead we fetch all raw documents, it severely impacts memory performance.

The solution is a **Multi-Tiered Filters Aggregation** that groups data logically inside Elasticsearch *before* sending a small, pre-calculated JSON payload back to n8n.

---

### Query Breakdown

#### Tier 1: System-Wide Time & Level Filtering
```json
"query": {
  "bool": {
    "must": [
      { "range": { "timestamp": { "gte": "now-24h", "lte": "now" } } },
      { "range": { "rule.level": { "gte": 3 } } }
    ]
  }
}
```
- **`size: 0` (top level):** Prevents Elasticsearch from returning raw documents. Only aggregation stats are returned.
- **Time Range:** Filters only alerts from the last 24 hours relative to the moment the query is executed.
- **Level Filter:** Set to `>= 3` (not 5) to ensure Falco Host events (rule level 3) are included. Higher-severity alerts from Suricata and Trivy (level 7–13) are also included.

---

#### Tier 2: Asset Isolation
```json
"assets": {
  "multi_terms": {
    "terms": [
      { "field": "agent.id" },
      { "field": "agent.name" }
    ],
    "size": 100
  }
}
```
- **Why:** Before analyzing any alert, the AI needs to know *which machine* it occurred on. Grouping by `agent.id` + `agent.name` guarantees output is separated per monitored endpoint.

---

#### Tier 3: Intelligent Sub-Bucketing

Inside each machine grouping, a `filter` aggregation splits logs into four processing streams based on `rule.groups` and `rule.id`.

##### Stream A: Network Infrastructure (Suricata)
```json
"suricata_attacks": {
  "filter": { "term": { "rule.groups": "suricata" } },
  "aggs": {
    "unique_src_ips": {
      "terms": { "field": "data.flow.src_ip", "size": 200 },
      "aggs": {
        "unique_network_flows": {
          "multi_terms": {
            "terms": [
              { "field": "rule.description" },
              { "field": "data.flow.dest_ip" },
              { "field": "data.flow.dest_port" }
            ],
            "size": 100
          }
        }
      }
    }
  }
}
```
- **Strategy:** First grouped by attacker source IP, then by the attack signature (description + destination IP + destination port). If one attacker targets five different ports, the AI correctly sees five distinct groupings. The `count` sub-aggregation tells the AI how many times each flow occurred.

---

##### Stream B: Container Behavior (Falco — rule 100207)
```json
"falco_container": {
  "filter": { "term": { "rule.id": "100207" } },
  "aggs": {
    "unique_containers": {
      "terms": { "field": "data.output_fields.container.name", "size": 50 },
      "aggs": {
        "unique_commands": {
          "multi_terms": {
            "terms": [
              { "field": "data.output_fields.user.name" },
              { "field": "data.output_fields.proc.cmdline" }
            ],
            "size": 200
          }
        }
      }
    }
  }
}
```
- **Why:** For commands executed inside Docker containers. Separating this from the host stream allows the AI to immediately attribute an action to a specific container service.
- **Strategy:** Grouped by `container.name` → `user.name` + `proc.cmdline`. Each unique (container, user, command) combination produces exactly one bucket with its own `start`, `end`, and `count`.

---

##### Stream C: Host Behavior (Falco — rule 100208)
```json
"falco_host": {
  "filter": { "term": { "rule.id": "100208" } },
  "aggs": {
    "unique_sessions": {
      "terms": { "field": "data.output_fields.user.name", "size": 50 },
      "aggs": {
        "unique_commands": {
          "multi_terms": {
            "terms": [
              { "field": "data.output_fields.proc.cmdline" },
              { "field": "data.output_fields.proc.pname" }
            ],
            "size": 200
          }
        }
      }
    }
  }
}
```
- **Why:** For commands executed directly on the host OS from interactive sessions. This stream only receives events that passed Falco's `user.loginuid != -1` filter at the source — guaranteeing only human-initiated activity (SSH, console) reaches the AI.
- **Strategy:** Grouped by `user.name` (who) → `proc.cmdline` + `proc.pname` (what command, spawned by which parent). The `proc.pname` field is the **critical context field**: `parent=bash` indicates a human typed this command; `parent=cron` indicates a scheduled job; `parent=python3` may indicate malware. The sample document includes `user.loginuid` for additional session attribution.

---

##### Stream D: Vulnerability Scanning (Trivy)
```json
"trivy_vulnerabilities": {
  "filter": { "terms": { "rule.groups": ["trivy", "vulnerability-detector"] } },
  "aggs": {
    "unique_images": {
      "terms": { "field": "data.image", "size": 50 },
      "aggs": {
        "unique_vulnerabilities": {
          "multi_terms": {
            "terms": [
              { "field": "data.vulnerability_id" },
              { "field": "data.pkg_name" },
              { "field": "data.severity" }
            ],
            "size": 200,
            "order": { "max_level": "desc" }
          },
          "aggs": {
            "max_level": { "max": { "field": "rule.level" } }
          }
        }
      }
    }
  }
}
```
- **Why:** Periodic Trivy scans generate duplicate alerts for the same CVE on every run. Grouping eliminates duplicates while preserving full context.
- **Strategy:** Grouped by `image` → `vulnerability_id` + `pkg_name` + `severity`. `severity` is included as a grouping key to guarantee HIGH and CRITICAL appear as separate buckets. Elasticsearch sorts results by `max_level` descending — CRITICAL CVEs appear first in the AI's input without any JavaScript post-processing. Each sample document includes `cvss_score`, `title`, and `fixed_version` for immediate AI context.
- **Pre-filtered at source:** Trivy script already filters to `--severity HIGH,CRITICAL --ignore-unfixed`, so only actionable CVEs (has a patch available, severity ≥ HIGH) reach this stream.

---

##### Stream E: Everything Else (Catch-All)
```json
"other_alerts": {
  "filter": {
    "bool": {
      "must_not": [
        { "term":  { "rule.groups": "suricata" } },
        { "terms": { "rule.groups": ["trivy", "vulnerability-detector"] } },
        { "term":  { "rule.groups": "falco" } }
      ]
    }
  },
  "aggs": {
    "unique_behaviors": {
      "terms": { "field": "rule.id", "size": 200 }
    }
  }
}
```
- **Why:** Catches Wazuh-native alerts not covered by the streams above — File Integrity Monitoring (Syscheck), general authentication events, and any other rule groups.
- **Strategy:** A `must_not` filter against all known streams acts as a guaranteed catch-all. Grouped by `rule.id` to deduplicate recurring alerts. The `count` tells the AI how many times each rule fired.

---

#### Tier 4: Output Rendering — Inside Every Stream
```json
"start": { "min": { "field": "timestamp" } },
"end":   { "max": { "field": "timestamp" } },
"count": { "value_count": { "field": "timestamp" } },
"sample": {
  "top_hits": {
    "size": 1,
    "_source": ["data", "rule"],
    "sort": [ { "timestamp": { "order": "desc" } } ]
  }
}
```
- **`min` / `max` timestamp:** The AI knows the exact first and last occurrence of each distinct event pattern — essential for understanding attack duration and persistence.
- **`count`:** Tells the AI how many times the event repeated. A command run once may be exploration; a command run 50 times in an hour is automation or brute force.
- **`top_hits` with `size: 1`:** Retrieves exactly one representative sample document per bucket, containing full `data` and `rule` fields for AI context.
- **`_source: ["data", "rule"]`:** Strips internal Elasticsearch metadata, returning only the security-relevant fields.
- **`sort` by `timestamp` (desc):** **CRITICAL TO PREVENT BUGS.** Without an explicit sort, `top_hits` attempts to sort by Lucene relevance score. Because we use filter aggregations (no text scoring), the score evaluates to `null`, triggering a `NullPointerException` crash in Elasticsearch/OpenSearch. Sorting by `timestamp` bypasses this engine bug while also feeding the AI the most recent sample for context.

---

### Field Reference: Falco Host Events

The following fields are available in `data.output_fields` for host events and inform the AI's analysis:

| Field           | Description                | AI Usage                                                                  |
| --------------- | -------------------------- | ------------------------------------------------------------------------- |
| `user.name`     | Process owner              | Who ran the command?                                                      |
| `user.loginuid` | Kernel-assigned session ID | Confirms interactive session (≥ 0) vs daemon (-1)                         |
| `proc.cmdline`  | Full command line          | What was executed?                                                        |
| `proc.pname`    | Parent process name        | How was it triggered? (`bash`=human, `cron`=scheduled, `sudo`=privileged) |
| `proc.pid`      | Process ID                 | Correlate with other events                                               |
