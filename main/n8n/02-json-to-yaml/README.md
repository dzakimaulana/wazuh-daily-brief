# JSON to YAML Transformer for AI Content (n8n Code Node)

## Overview

This document explains the JavaScript snippet required in n8n to transform the heavily nested JSON aggregations returned by the Elasticsearch/Wazuh query into a clean, token-efficient YAML string.

This script should be placed inside a **Code Node**, immediately following the HTTP Request node that fetches the alerts, and immediately preceding the AI Agent node.

## Why We Use This Script

Feeding raw, nested Elasticsearch JSON (which includes `doc_count`, `key`, `hits`, etc.) directly into an AI prompt consumes a massive amount of token context and increases inference costs. 

This script:
1. **Reduces Token Usage (~40-50%):** Strips away structural JSON boilerplate and returns pure indentation-based YAML.
2. **Maintains The Attack Chain:** Groups alerts by `agent.id`.
3. **Identifies Outbound Scans:** Explicitly labels Suricata grouped IPs as `source_ip` (critical for malware calling home).
4. **Pulls Human Context:** Identifies `euid` mappings by digging into the raw `_source` data to pull out the human readable `username`.
5. **Maintains Timeline:** Pulls the `min` and `max` timestamps (`first_seen` and `last_seen`) to let the AI build a chronological narrative.

## The Script

> **See file:** `script.js`
> *Note: Open this file and use `Ctrl + A` to copy the JavaScript code easily.*

## How to Configure the AI Node

Once this Code Node has executed successfully, the resulting data inside n8n will sit under a key named `yaml_report`. 

In your n8n **AI Agent Node**, you can inject this string into the System Prompt or User Prompt by referencing the Code Node's output:

> "You are an expert SOC Analyst. Analyze the following daily security logs and build an attack chain narrative grouping events chronologically by agent:
>
> \`{{ $node["Code Node Name"].json["yaml_report"] }}\`"
