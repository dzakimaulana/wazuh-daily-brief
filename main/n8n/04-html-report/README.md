# Professional SIEM Daily Report (HTML)

This directory contains the n8n script used to generate a professional HTML SIEM report from the AI's JSON output. You can use this format in an n8n **Code Node**, and pass its output to a **Send Email** node, Gotenberg, or a ConvertAPI node for professional, corporate delivery.

---

## The HTML Generation Script

This script reads the AI's JSON output (including threat levels, attacking IP indicators, vulnerable Docker images, and analyst summaries) and generates a clean, styled HTML string. The output incorporates Chart.js for visualization and inline styling for broad email client compatibility.

> **See file:** `script.js`
> *Note: Open this file and use `Ctrl + A` to copy the javascript code easily, then paste it into your n8n "Run Once for All Items" Code Node.*
