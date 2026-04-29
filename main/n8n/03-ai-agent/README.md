# AI Agent Configuration: Prompts & Output Parser

## 1. Direction: SOC Analyst vs. SIEM Daily Report

You should frame the AI's role around the **SOC Analyst** persona rather than a simple **SIEM Daily Report**.

**Why?**

* **SIEM Daily Reports** tend to be dry, statistical summaries (e.g., "We had 5,000 alerts today. Top rule was 1002."). We already have Elasticsearch doing the mathematical aggregation, so we don't need the AI to do math (which AI is notoriously bad at).
* **SOC Analysts** look for **Attack Chains**, context, and narratives. AI is incredibly well-suited to look at the YAML output, connect a Suricata network attack to an Audit command on the same agent, and say "This looks like a coordinated attack from X country."

**The compromise:** The AI *acts* as the SOC Analyst analyzing the data, but forces its output into a structured format. We then use that structured output to generate the visual **Daily Report** in the next n8n step.

---

## 2. System Message (The Persona)

The System Message sets the persona, the rules of engagement, and the tone. We want it to be highly professional and to ignore generic "internet noise".

> **See file:** `ai-system-prompt.txt`
> *Note: Open this file and use `Ctrl + A` to copy the prompt easily.*

---

## 3. User Message (The Data & Request)

The User Message passes the actual data payload and the specific request for this execution.

> **See file:** `ai-user-prompt.txt`
> *Note: Open this file and use `Ctrl + A` to copy the prompt easily.*

*(Note: Replace `{{ $json.yaml_report }}` with the actual expression pulling from your Code node if it differs).*

---

## 4. Output Parser (Structured JSON Schema)

To make the AI's response easy to use in n8n (e.g., to map into a beautiful HTML email or markdown document), you should force the AI to return structured JSON using an n8n **Structured Output Parser** (or by providing the JSON schema in the Advanced settings of the AI model).

**JSON Schema Definition:**

> **See file:** `ai-output-schema.json`
> *Note: Open this file and use `Ctrl + A` to copy the JSON schema easily.*

### Next Steps in the Workflow

Once the AI Agent processes the User Message and outputs according to this Schema, your n8n output will be perfectly formatted JSON. You can then attach a **Markdown** or **HTML Node** after the AI Agent to format these variables (e.g., `{{ $json.executive_summary }}`) into your final Daily Report to send via email, Telegram, or Slack!
