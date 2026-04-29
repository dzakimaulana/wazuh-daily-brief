# Wazuh AI Reporter

![n8n](https://img.shields.io/badge/n8n-Workflow_Automation-EF6C00?logo=n8n&logoColor=white)
![Wazuh](https://img.shields.io/badge/Wazuh-SIEM-005571?logoColor=white)
![Elasticsearch](https://img.shields.io/badge/Elasticsearch-Data_Source-005571?logo=elasticsearch&logoColor=white)
![Telegram](https://img.shields.io/badge/Telegram-Delivery-26A5E4?logo=telegram&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

> An automated pipeline that ingests Wazuh security alerts, analyzes them with an AI agent acting as a SOC analyst, and delivers structured daily PDF reports to Telegram.

---

## Overview

Raw Wazuh alerts are noisy, voluminous, and hard to act on quickly. Wazuh AI Reporter solves this by automating the full reporting cycle on a schedule:

1. **Fetch** — pulls the last 24 hours of categorized alerts from the Wazuh Indexer (Elasticsearch)
2. **Preprocess** — strips metadata, deduplicates, groups by asset and attacker, converts to compact YAML
3. **Analyze** — sends the YAML payload to an LLM agent configured with a SOC analyst persona; the agent correlates events into attack chains, identifies vulnerable assets, and produces structured JSON output
4. **Report** — renders the structured output into a styled HTML template, converts it to PDF via Gotenberg, and delivers it to a Telegram chat with an executive summary caption

The result is a daily PDF that reads like a tier-1 analyst wrote it, not a raw log dump.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Target["Target Server / Host"]
        direction TB
        Falco["Falco (Runtime Security)"]
        Trivy["Trivy (Vuln Scanner)"]
        Suricata["Suricata (Network IDS)"]
        Auditd["Auditd (System Auditing)"]
        Native["Native Events (FIM, Sysmon)"]
        WA["Wazuh Agent"]
    end

    subgraph Wazuh["Wazuh Server"]
        direction TB
        WM{"Wazuh Manager"}
        WI[("Wazuh Indexer")]
    end

    subgraph N8NServer["n8n Server (Docker)"]
        direction TB
        N8N["n8n Orchestrator"]
        Gotenberg["Gotenberg PDF Engine"]
    end

    subgraph External["External Services"]
        direction TB
        LLM["LLM API"]
        Tele["Telegram Bot API"]
    end

    User(("Security Analyst"))

    Falco & Trivy & Suricata & Auditd & Native -.->|Alerts & Events| WA
    WA ==>|Forward Logs| WM
    WM ==>|Index Data| WI

    WI -->|1. Fetch JSON Data| N8N
    N8N -->|2. Send Prompt & Config| LLM
    LLM -.->|3. Return Analysis| N8N
    N8N -->|4. Convert HTML| Gotenberg
    Gotenberg -.->|5. PDF Report| N8N
    N8N -->|6. Deliver Report| Tele
    Tele -.->|7. Send Notification| User
```

---

## Report Delivery Flow

```mermaid
sequenceDiagram
    autonumber

    participant Target as Target Server
    participant Wazuh as Wazuh Server
    participant n8n as n8n Server
    participant AI as LLM API
    participant Telegram as Telegram

    Note over Target, Wazuh: Continuous Monitoring
    Target-)Wazuh: Send Log & Event Data

    Note over n8n, Telegram: Scheduled Reporting (Daily)
    n8n->>n8n: Scheduler Triggered

    par Data Collection
        n8n->>+Wazuh: Fetch Alerts by Category
        Wazuh-->>-n8n: Raw Alerts Data
    and
        n8n->>+Wazuh: Fetch Assets Data
        Wazuh-->>-n8n: Assets Information
    end

    n8n->>n8n: Extract Fields · Deduplicate · Group by Asset
    n8n->>n8n: Convert to Compact YAML

    n8n->>+AI: Analyze Alerts (SOC Analyst Persona)
    AI-->>-n8n: Asset Summaries with Evidence

    alt Attacker Detected
        n8n->>+AI: Construct Attack Chain
        AI-->>-n8n: Attack Chain with Evidence
    end

    alt Vulnerabilities Found
        n8n->>+AI: Generate Remediation Recommendations
        AI-->>-n8n: Recommendations with Evidence
    end

    n8n->>n8n: Render HTML Report Template
    n8n->>n8n: Convert HTML to PDF

    n8n->>+Telegram: Send PDF + Executive Summary
    Telegram-->>-n8n: Delivery Confirmation
```

---

## Key Features

- **Multi-source alert ingestion** — covers Suricata network events, Falco container/host behavior, Trivy vulnerability scans, and all other Wazuh-native alerts (FIM, authentication) in a single query
- **Token-efficient preprocessing** — a JavaScript transform stage compresses nested Elasticsearch aggregations into YAML, reducing LLM token usage by ~40–50%
- **SOC analyst AI persona** — the LLM is prompted to find attack chains and narrative context rather than generating statistical summaries (which Elasticsearch already handles)
- **Structured JSON output** — the AI is forced to return a defined JSON schema, making downstream HTML templating deterministic
- **PDF delivery via Telegram** — reports are sent as PDF documents with an inline executive summary caption, including color-coded threat level indicators
- **Fully configurable** — prompts, output schema, HTML template, and Elasticsearch query are all stored as separate files for easy customization

---

## Prerequisites

| Component | Purpose | Notes |
|---|---|---|
| [Wazuh](https://wazuh.com) | SIEM + alert indexing | Self-hosted; Manager + Indexer |
| [n8n](https://n8n.io) | Workflow orchestrator | Self-hosted (Docker recommended) |
| [Gotenberg](https://gotenberg.dev) | HTML → PDF conversion | Runs as a Docker sidecar |
| LLM API | AI analysis | Any OpenAI-compatible endpoint |
| Telegram Bot | Report delivery | Created via [@BotFather](https://t.me/BotFather) |
| Falco | Runtime security on target | Installed on monitored endpoints |
| Trivy | Container vulnerability scanner | Installed on monitored endpoints |
| Suricata | Network IDS | Integrated with Wazuh agent |
| Auditd | System call auditing | Installed on monitored endpoints |

---

## Project Structure

```
main/
├── [Main] Wazuh_...json              # n8n workflow — import this first
│
├── n8n/
│   ├── 01-elasticsearch/
│   │   ├── query.json                # Multi-tier Elasticsearch aggregation query
│   │   └── README.md                 # Query strategy & field documentation
│   │
│   ├── 02-json-to-yaml/
│   │   ├── script.js                 # n8n Code Node: JSON → YAML preprocessor
│   │   └── README.md
│   │
│   ├── 03-ai-agent/
│   │   ├── ai-system-prompt.md       # LLM system prompt (SOC analyst persona)
│   │   ├── ai-user-prompt.md         # LLM user prompt template
│   │   ├── ai-output-schema.json     # Structured output JSON schema
│   │   ├── example-ai-result.json    # Example of expected AI output
│   │   └── README.md                 # Prompt design rationale
│   │
│   ├── 04-html-report/
│   │   ├── script.js                 # n8n Code Node: HTML report generator
│   │   └── README.md
│   │
│   ├── 05-telegram-notifications/
│   │   └── README.md                 # Telegram node configuration guide
│   │
│   └── 06-future-improvements/
│       └── ai-token-limit-precautions.md  # Batch processing roadmap for scale
│
├── target/
│   ├── falco_rules.local.yaml        # Custom Falco rules for the target server
│   └── trivy_scan.sh                 # Trivy scan script (run via cron)
│
└── wazuh/
    └── local_rules.xml               # Custom Wazuh detection rules
```

---

## Configuration Guide

### Step 1 — Wazuh: Deploy Custom Detection Rules

The workflow relies on two custom rule IDs (`100207`, `100208`) to identify Falco container and host events. Without these, the Elasticsearch query will return no results for those categories.

1. Copy `main/wazuh/local_rules.xml` to your Wazuh Manager:

```bash
scp main/wazuh/local_rules.xml root@<wazuh-manager>:/var/ossec/etc/rules/local_rules.xml
```

2. Restart the Wazuh Manager to apply:

```bash
systemctl restart wazuh-manager
```

---

### Step 2 — Target Server: Falco & Trivy Setup

Each monitored endpoint needs Falco and Trivy installed, plus a Wazuh Agent forwarding their output.

#### Falco Custom Rules

1. Copy `main/target/falco_rules.local.yaml` to the target server:

```bash
scp main/target/falco_rules.local.yaml root@<target-server>:/etc/falco/falco_rules.local.yaml
```

2. Restart Falco:

```bash
systemctl restart falco
```

#### Trivy Vulnerability Scanning (Scheduled)

The `trivy_scan.sh` script runs Trivy against local container images and outputs results in a format that Wazuh can ingest.

1. Copy the script to the target server:

```bash
scp main/target/trivy_scan.sh root@<target-server>:/usr/local/bin/trivy_scan.sh
chmod +x /usr/local/bin/trivy_scan.sh
```

2. Schedule it via cron (daily at midnight, for example):

```bash
crontab -e
# Add:
0 0 * * * /usr/local/bin/trivy_scan.sh
```

---

### Step 3 — n8n: Import & Configure the Workflow

#### 3.1 Install n8n + Gotenberg

Run both services via Docker Compose. Gotenberg must be accessible from n8n's network:

```yaml
services:
  n8n:
    image: n8nio/n8n
    ports:
      - "5678:5678"
    environment:
      - N8N_BASIC_AUTH_ACTIVE=true
      - N8N_BASIC_AUTH_USER=admin
      - N8N_BASIC_AUTH_PASSWORD=<your-password>
    volumes:
      - n8n_data:/home/node/.n8n

  gotenberg:
    image: gotenberg/gotenberg:8
    ports:
      - "3000:3000"

volumes:
  n8n_data:
```

#### 3.2 Import the Workflow

1. Open your n8n instance at `http://<n8n-host>:5678`
2. Go to **Workflows → Import from file**
3. Upload `main/[Main] Wazuh_ Generate Daily AI Security Report (Schedule).json`

#### 3.3 Configure Elasticsearch Credentials

In the imported workflow, locate the **HTTP Request** node used to fetch alerts.

| Parameter | Value |
|---|---|
| URL | `https://<wazuh-indexer>:9200/<index-name>/_search` |
| Authentication | Basic Auth |
| Username | Your Wazuh Indexer username |
| Password | Your Wazuh Indexer password |

> The Elasticsearch query is already embedded in `main/n8n/01-elasticsearch/query.json`. Copy it into the node's **Body** field.

#### 3.4 Configure the AI Agent

Locate the **AI Agent** node and set up the LLM credentials.

| Parameter | Value |
|---|---|
| Credential Type | OpenAI API (or compatible) |
| API Key | Your LLM API key |
| Model | `gpt-4o` or equivalent |
| System Prompt | Content of `main/n8n/03-ai-agent/ai-system-prompt.md` |
| User Prompt | Content of `main/n8n/03-ai-agent/ai-user-prompt.md` |

Attach a **Structured Output Parser** node using the schema from `main/n8n/03-ai-agent/ai-output-schema.json`.

> See `main/n8n/03-ai-agent/README.md` for a full explanation of the prompt design and why the SOC analyst persona is used instead of a standard summarization prompt.

#### 3.5 Configure the PDF Engine

Locate the **HTTP Request** node that calls Gotenberg.

| Parameter | Value |
|---|---|
| Method | `POST` |
| URL | `http://gotenberg:3000/forms/chromium/convert/html` |
| Body | HTML string from the **Code: HTML Report** node |

#### 3.6 Configure Telegram Delivery

Locate the **Telegram** node and configure the following credentials:

1. Go to **Credentials → New → Telegram API**
2. Enter your Bot Token (see [Step 4](#step-4--telegram-create-a-bot) below)

Then configure the node:

**To send a PDF report:**

| Parameter | Value |
|---|---|
| Resource | `Document` |
| Operation | `Send Document` |
| Chat ID | Your group or channel ID |
| Binary Property | `data` (output from Gotenberg node) |
| Parse Mode | `Markdown` |
| Caption | See `main/n8n/05-telegram-notifications/README.md` for the full caption template with threat-level emoji mapping |

**To send text only (no PDF engine required):**

| Parameter | Value |
|---|---|
| Resource | `Message` |
| Operation | `Send Message` |
| Chat ID | Your group or channel ID |
| Parse Mode | `Markdown` |

> The caption uses n8n expressions like `{{ $json.executive_summary }}` and `{{ $json.overall_threat_level }}` mapped from the AI output schema.

#### 3.7 Set the Schedule

Locate the **Schedule Trigger** node and configure the cron expression for your desired reporting time.

**Examples:**

| Schedule | Cron Expression |
|---|---|
| Daily at 06:00 | `0 6 * * *` |
| Daily at 08:00 | `0 8 * * *` |
| Twice daily (06:00 and 18:00) | `0 6,18 * * *` |

---

### Step 4 — Telegram: Create a Bot

1. Open Telegram and search for [@BotFather](https://t.me/BotFather)
2. Send `/newbot` and follow the prompts to get a **Bot Token**
3. Add the bot to your target group or channel as an admin
4. Get the **Chat ID**:
   - For a group: add `@userinfobot` to the group and it will display the chat ID
   - For a channel: use `https://api.telegram.org/bot<token>/getUpdates` and look for `"chat":{"id":...}`
5. Enter the Bot Token in the n8n Telegram credential and the Chat ID in the node configuration

---

## AI Agent Design

The AI is deliberately configured as a **SOC Analyst**, not a reporting bot. The distinction matters:

- A standard report summarizes statistics ("5,000 alerts fired today")
- A SOC analyst finds attack chains ("Suricata detected a port scan from `1.2.3.4`, followed 10 minutes later by a Falco alert for a reverse shell spawned inside `web-app` container on the same host — likely exploitation of CVE-2024-XXXX")

The LLM receives compact YAML (preprocessed from raw Elasticsearch JSON) and is forced to return a strict JSON schema that the HTML template consumes deterministically.

All prompt files and the output schema are in `main/n8n/03-ai-agent/`. They are plain text files — open and edit them directly to tune the AI's behavior without touching the n8n workflow.

---

## Scaling to Multiple Agents

The current architecture processes all agents in a single LLM call. This works well for small deployments (1–10 agents) but will hit LLM context window limits at scale.

`main/n8n/06-future-improvements/ai-token-limit-precautions.md` documents the recommended batch-processing approach using n8n's Loop node to chunk agents into groups of 10–15 before sending to the AI.

---

## Tech Stack

| Layer | Technology |
|---|---|
| SIEM | Wazuh (Manager + Indexer) |
| Runtime Security | Falco |
| Vulnerability Scanning | Trivy |
| Network IDS | Suricata |
| System Auditing | Auditd |
| Workflow Automation | n8n |
| Data Source | Elasticsearch (Wazuh Indexer) |
| AI Analysis | LLM API (OpenAI-compatible) |
| PDF Generation | Gotenberg |
| Delivery | Telegram Bot API |

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
