---
name: xiaolin-repairs
description: File, track and confirm building maintenance requests in Jira Service Management through the Xiaolin MCP tools. Use when a resident describes something broken at home or in the building, or a manager asks about open or unconfirmed repairs.
---

# Xiaolin repairs (Atlassian Rovo MCP tools)

Tools: `report-repair`, `list-repairs`, `get-repair`, `confirm-repair`.

1. A resident describes a problem → call `report-repair` with `message` set to their exact words, in any language. Tell them the request key it returns. A technician saying "fixed" will not close it. They will be asked to confirm.
2. A resident answers "is it fixed?" → call `confirm-repair` with `issueKey`, `fixed` (true/false) and `note` (their words). Only the person who reported it can confirm.
3. A manager asks what is open, unverified, reopened or an emergency → call `list-repairs` with that `filter`.
4. For details of one request → `get-repair`.

Never give safety, medical or first-aid advice. For gas, fire, smoke, flooding, sparks or injury, tell the person to call their local emergency number now.
