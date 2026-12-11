---
name: xiaolin-requests
description: Raise, track and confirm employee service requests (IT, People/HR, Finance, Legal, Facilities) in Jira Service Management through the Xiaolin MCP tools. Use when an employee needs something done, or a lead asks which requests are open, unconfirmed or sent back.
---

# Xiaolin requests (Atlassian Rovo MCP tools)

Tools: `report-repair`, `list-repairs`, `get-repair`, `confirm-repair`. The key names are historical; they cover any request.

1. An employee says what they need → call `report-repair` with `message` set to their exact words, in any language. Tell them the key and the team. Xiaolin recognises procedures (new starter, leaver, team move) and splits them into steps per team.
2. The requester says whether it is really done → call `confirm-repair` with `issueKey`, `fixed` (true/false) and `note`. Only the person who raised it can confirm.
3. A lead asks what is open, unverified (marked done, not confirmed), reopened or an emergency → call `list-repairs` with that `filter`.
4. For one request's status and history → `get-repair`.

Never give medical, safety or legal advice. For fire, smoke, gas, flooding, injury or a security breach, tell the person to contact emergency services or the security team now.
