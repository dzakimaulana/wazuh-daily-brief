# Wazuh Daily Brief

![n8n](https://img.shields.io/badge/n8n-Workflow_Automation-EF6C00?logo=n8n&logoColor=white)
![Wazuh](https://img.shields.io/badge/Wazuh-SIEM-005571?logoColor=white)
![Elasticsearch](https://img.shields.io/badge/Elasticsearch-Data_Source-005571?logo=elasticsearch&logoColor=white)
![Telegram](https://img.shields.io/badge/Telegram-Delivery-26A5E4?logo=telegram&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

> An automated pipeline that ingests Wazuh security alerts, analyzes them with an LLM agent acting as a SOC analyst, and delivers structured daily PDF reports to Telegram.

---

## Overview

Raw Wazuh alerts are noisy, voluminous, and hard to act on quickly. Wazuh Daily Brief solves this by automating the full reporting cycle on a schedule:

1. **Fetch** — pulls the last 24 hours of categorized alerts from the Wazuh Indexer
2. **Preprocess** — strips metadata, deduplicates, groups by asset and attacker, converts to compact YAML
3. **Analyze** — sends the YAML payload to an LLM agent configured with a SOC analyst persona; the agent correlates events into attack chains, identifies vulnerable assets, and produces structured JSON output
4. **Report** — renders the structured output into a styled HTML template, converts it to PDF via Gotenberg, and delivers it to Telegram with an executive summary caption

---

## System Architecture

![System Architecture](assets/diagrams/system-architecture.svg)

---

## n8n Workflow

![n8n Workflow](assets/diagrams/n8n-workflow.jpg)

---

## Key Features

- **Multi-source alert ingestion** — covers Suricata network events, Falco container/host behavior, Trivy vulnerability scans, and all other Wazuh-native alerts (FIM, authentication) in a single query
- **Token-efficient preprocessing** — compresses nested Elasticsearch aggregations into YAML, reducing LLM token usage by ~40–50%
- **SOC analyst AI persona** — the LLM finds attack chains and narrative context rather than generating statistical summaries
- **Structured JSON output** — the AI returns a defined JSON schema, making downstream HTML templating deterministic
- **PDF delivery via Telegram** — reports are sent as PDF documents with an inline executive summary and color-coded threat level indicators
- **Fully customizable** — prompts, output schema, HTML template, and Elasticsearch query are stored as separate files

---

## Prerequisites

| Component | Purpose |
|---|---|
| [Wazuh](https://wazuh.com) | SIEM + alert indexing (Manager + Indexer) |
| [n8n](https://n8n.io) | Workflow orchestrator (self-hosted) |
| [Gotenberg](https://gotenberg.dev) | HTML to PDF conversion (Docker sidecar) |
| LLM API | AI analysis (OpenAI-compatible endpoint) |
| Telegram Bot | Report delivery |
| Falco | Runtime security on monitored endpoints |
| Trivy | Container vulnerability scanner on monitored endpoints |

---

## Project Structure

```
main/
├── [Main] Wazuh_...json              # n8n workflow — import this first
│
├── n8n/
│   ├── 01-elasticsearch/             # Elasticsearch query + strategy docs
│   ├── 02-json-to-yaml/              # JSON to YAML preprocessor script
│   ├── 03-ai-agent/                  # LLM prompts, output schema, examples
│   ├── 04-html-report/               # HTML report generator script
│   ├── 05-telegram-notifications/    # Telegram node configuration guide
│   └── 06-future-improvements/       # Batch processing roadmap for scale
│
├── target/
│   ├── falco_rules.local.yaml        # Custom Falco rules for target servers
│   └── trivy_scan.sh                 # Trivy scan script (run via cron)
│
└── wazuh/
    └── local_rules.xml               # Custom Wazuh detection rules
```

---

## Quick Start

### 1. Deploy Wazuh Custom Rules

Copy `main/wazuh/local_rules.xml` to your Wazuh Manager and restart:

```bash
cp main/wazuh/local_rules.xml /var/ossec/etc/rules/local_rules.xml
systemctl restart wazuh-manager
```

### 2. Set Up Target Servers

Deploy Falco rules and schedule the Trivy scan on each monitored endpoint:

```bash
cp main/target/falco_rules.local.yaml /etc/falco/falco_rules.local.yaml
systemctl restart falco

cp main/target/trivy_scan.sh /usr/local/bin/trivy_scan.sh
chmod +x /usr/local/bin/trivy_scan.sh
# Add to cron: 0 0 * * * /usr/local/bin/trivy_scan.sh
```

### 3. Start n8n + Gotenberg

```yaml
services:
  n8n:
    image: n8nio/n8n
    ports:
      - "5678:5678"
    volumes:
      - n8n_data:/home/node/.n8n

  gotenberg:
    image: gotenberg/gotenberg:8
    ports:
      - "3000:3000"

volumes:
  n8n_data:
```

### 4. Import the Workflow

In n8n: **Workflows → Import from file** → upload `main/[Main] Wazuh_...json`

### 5. Configure Credentials

Inside the imported workflow, configure the following nodes:

| Node | What to Set |
|---|---|
| HTTP Request (Elasticsearch) | Wazuh Indexer URL + Basic Auth credentials |
| AI Agent | LLM API key and model |
| HTTP Request (Gotenberg) | Gotenberg URL (`http://gotenberg:3000/...`) |
| Telegram | Bot token + Chat ID |
| Schedule Trigger | Cron expression (e.g. `0 6 * * *` for daily at 06:00) |

> See each subfolder inside `main/n8n/` for detailed configuration guides per node.

---

## AI Agent Design

The AI is configured as a **SOC Analyst**, not a reporting bot. It receives compact YAML preprocessed from Elasticsearch JSON and is forced to return a strict JSON schema that the HTML template consumes deterministically. All prompt files and the output schema are in `main/n8n/03-ai-agent/` — edit them directly to tune behavior without touching the workflow.

---

## Scaling

For deployments beyond ~10 agents, the single-call LLM architecture will approach context window limits. See `main/n8n/06-future-improvements/ai-token-limit-precautions.md` for the recommended batch processing approach.

---

## Tech Stack

| Layer | Technology |
|---|---|
| SIEM | Wazuh (Manager + Indexer) |
| Runtime Security | Falco |
| Vulnerability Scanning | Trivy |
| Network IDS | Suricata |
| Workflow Automation | n8n |
| AI Analysis | LLM API (OpenAI-compatible) |
| PDF Generation | Gotenberg |
| Delivery | Telegram Bot API |

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
