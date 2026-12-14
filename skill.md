---
name: tiko-requests
description: Work with employee service requests in Jira Service Management through Tiko's MCP tools, where only the person who asked can close a request. Use when an employee needs something done, when an AI agent thinks it has resolved a request, or when a lead asks which requests are open, unconfirmed or sent back.
---

# Tiko requests (Atlassian Rovo MCP tools)

Tiko is a Forge app for Jira Service Management. Its rule: **an AI agent can say a request is done; only the person who asked can close it.** Jira refuses everyone else's close until that person confirms.

Tools: `raise-request`, `list-requests`, `get-request`, `confirm-request`. They run as the person using you, and only return requests that person can see in Jira.

## If you are an agent that resolves requests
- When you think a request is resolved, say so on the request, or ask the team to press Done in the Tiko panel. **Don't try to close it yourself.** If you do, Jira refuses with "Only the person who asked can close this request…". That is expected: Tiko labels the request `tiko-agent-closed` and asks the person who asked within five minutes.
- **Never work around the refusal**: don't retry, change fields or use another transition to close it. It closes when the person who asked says yes.
- To see whether your "done" held up: `get-request`, or JQL `labels = tiko-agent-closed AND labels = tiko-confirmed` (held up) and `labels = tiko-agent-closed AND labels = tiko-reopened` (sent back).

## Everyday use
1. An employee says what they need → `raise-request` with `message` set to their exact words, in any language. Tell them the key and the team. Tiko splits known processes (new starter, leaver, team move) into steps, each with its owner.
2. The person who asked says whether it is really sorted → `confirm-request` with `issueKey`, `fixed` (true/false) and `note`. Only the person who raised it can confirm; it fails for anyone else.
3. A lead asks what is open, `unverified` (said done, not confirmed), `reopened` (sent back after a done), `urgent` or an `emergency` → `list-requests` with that `filter`, and optionally `team` (it, hr, finance, legal, facilities, general).
4. One request's status, who has it and its recent history → `get-request` with `issueKey`.

## Don't
- Don't confirm a request for someone, or tell them it is closed before they have said yes.
- Don't give medical, safety or legal advice. For fire, smoke, gas, flooding, injury or a security breach, tell the person to contact emergency services or the security team now.
