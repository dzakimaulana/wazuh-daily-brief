# Future Improvement: AI Token Limit Handling (Batch Processing)

## Background
Currently, the Wazuh Daily Report workflow queries Elasticsearch for 24-hours of security events and compresses them into a single YAML payload using the **Convert JSON to YAML** script. This single payload is then evaluated by the **AI Model** in a single pass to generate an HTML report.

## The Challenge
Since the platform is presently monitoring a single agent (one endpoint), the generated YAML payload fits safely within the context frame limit of OpenAI models.
However, as the Wazuh deployment scales out to hundreds or thousands of agents, the combined YAML payload for *all* agents will grow exponentially. A payload combining data from 500 agents will likely exceed the LLM's maximum token threshold (context window limits), causing the workflow to throw an error and fail abruptly.

## The Solution: Loop Node Implementation (Batch Processing)
To prevent token limit failures during future scaling, the workflow must be updated to process events in manageable "chunks" or batches.

### Implementation Guide

When scaling to multiple agents, structurally implement the following steps in the n8n workflow:

1. **Extract Data**: Fetch all agents from Elasticsearch as normal.
2. **Chunk Generation**: Modify the `Convert JSON to YAML` code node. Instead of returning a single giant string of YAML, revise the JavaScript to return an **Array of chunks** (e.g., each chunk contains the YAML for exactly 10-15 agents).
3. **Loop Node**: Add a **Loop Node** (formerly known as `Split In Batches`) taking the Array as input, and configure it to process `1` chunk at a time.
4. **AI Generation**: Connect the Loop node's exit to the AI generation node. The AI will receive the YAML for 10 agents, generate the structured HTML output strictly for those 10, and then pass it along.
5. **Close the Loop**: Connect the output of the AI node back to the entrance of the Loop node. The loop will then extract and process Chunk 2, then Chunk 3, running iteratively.
6. **Re-assemble / Merge**: Once the loop is finished and routes the data out of the `Done` port, employ an **Aggregate** node. Configure it to concatenate/merge all the individual HTML outputs back into one continuous HTML body.
7. **Finalize PDF / Email**: Pass the fully aggregated HTML document to Gotenberg for PDF rendering, and ultimately dispatch it to Telegram as intended.

## Important Note
**Do not implement this feature immediately.** This documentation acts as a roadmap for future infrastructure scaling. Implementing looping mechanisms introduces execution time overhead and structural complexity that is wholly unnecessary for the current state (a single-agent environment). Proceed with this modification only when the environment approaches LLM context limitations.
