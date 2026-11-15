# Architecture rules
- Keep threat-intelligence AI extraction in an Edge Function using shared, server-only gateway helpers; browser code must never contain prompts or private AI keys.
- Analyze RSS-provided article text in explicit, sequential batches and retain evidence plus source references; do not fetch arbitrary article URLs or automatically replay failed AI requests.