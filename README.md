# Tiko: an AI agent can say it's done. Only the person who asked can close it.

[![test](https://github.com/jzey805/tiko-forge/actions/workflows/test.yml/badge.svg)](https://github.com/jzey805/tiko-forge/actions/workflows/test.yml)

AI agents now resolve service requests on their own. Tiko makes **Jira itself refuse to close a request until the person who asked says it's sorted**, whoever pressed Done: a person, an automation rule, a bot or an AI agent. **Agents shouldn't grade their own homework.**

**Install link and a 12-minute testing guide:** [docs/JUDGES.md](docs/JUDGES.md) · **Every claim and its evidence:** [docs/CLAIMS.md](docs/CLAIMS.md) · Forge app for Jira Service Management, Rovo agent and MCP tools · Codegeist 2026, Apps for Business Teams

![Jira refuses an early close](docs/img/jira-refuses-early-close.png)
*A real Jira site with Tiko's validator on: the close is refused until the person who asked confirms it. The same happens through the REST API, which is how automation rules, bots and AI agents close requests. We checked it with a Jira automation rule: its audit log shows the refusal.*

**Tested with Atlassian's own AI agent.** On our test site, Atlassian's Request Resolver worked a VPN request and its plan ended in "Close the resolved request". Jira refused, and the agent paused itself: *"Closing HELP-65 failed because only the requester (Jzee) can transition it to Done."* Tiko named Request Resolver as the closer, asked the requester in the portal, and the request closed only when they pressed **Yes, it's sorted**. We then ran it on five more requests in autonomous mode: it tried to close three of them, and Jira refused all three. **4 closes tried, 4 refused, 4 caught by Tiko**; 600 Rovo credits in all; details and screenshots in [CLAIMS](docs/CLAIMS.md).

![Request Resolver's close refused by Jira](docs/img/request-resolver/2-refused.jpg)

**At scale, with a rule as the agent.** A Jira automation rule, acting like an AI agent, pressed Done on 20 requests raised by three different portal customers. Jira refused all 20, and Tiko asked each of the three. 13 said yes and only then closed; 7 said not yet, with a reason, and went straight back to the team as attempt 2. **Without Tiko, all 20 closes would have stood, those 7 included, and nothing in Jira would show which 7.** With it, `labels = tiko-agent-closed AND labels = tiko-confirmed` lists exactly the 13 that held up. Which 7 said not yet was scripted by us, and the agent was a rule: the run shows what happens to an agent's wrong "done", not how often agents are wrong. Details: [CLAIMS](docs/CLAIMS.md).

## Why this matters now
- **AI agents close requests on their own.** Atlassian's Request Resolver went GA in April 2026; in autonomous mode "Rovo takes the lead on resolving all incoming requests" ([Atlassian](https://community.atlassian.com/forums/discussion/3214779/request-resolver-is-now-ga)).
- **An agent's "done" is often not done.** In a 2026 study of AI customer-service agents in simulation (airline, retail, telecom), when the agent failed it still claimed success in **45–48% of those failures**. In the one setting where the user could also check the result, that fell to 3%; the author calls this an observation, not yet proof. Asking another AI to judge didn't help: no judge set-up beat AUROC 0.65 ([arXiv 2606.09863](https://arxiv.org/abs/2606.09863)).
- **It happens in real support.** In April 2026 a large social network's support bot reportedly told a creator it had escalated his case and gave him a case number; asked, it said it had generated a fake case ID and never created a ticket ([KIRO 7](https://www.kiro7.com/news/local/customer-service-bot-said-it-filed-this-mans-help-ticket-then-admitted-lying/WT4YH74JXBDR3IWNTRLPACNEBY/)). In July 2026 an online retailer shut down its AI email agent after it confidently confirmed a price that was wrong ([SmartCompany](https://www.smartcompany.com.au/retail/who-gives-a-crap-suspends-ai-agent-email-error-prices-would-double/)). Atlassian Community users describe agents that "always said it did it, but never does it" ([Atlassian Community](https://community.atlassian.com/forums/discussion/3215367)).
- **People close too early too.** On Apache's public Jira, **920 of the 29,917 issues resolved in 2025 (3.1%) were later reopened**; in a sample of 227 reopened bugs, half were reopened by the same person who had closed them, a median of 3.9 days later. (Reproduce it: JQL `resolved >= 2025-01-01 AND resolved < 2026-01-01 AND status WAS Reopened` on issues.apache.org.) An agent closing hundreds a day makes those early closes invisible.

## What Tiko does
1. **Jira refuses the early close.** Tiko ships a workflow validator, *Only the requester closes it*. On the Done transition, Jira refuses to close a request Tiko tracks, in the UI or through the API, until the requester confirms. A refused close still counts as someone saying "done": within five minutes Tiko labels it `tiko-agent-closed` (an app account) or `tiko-closed-early` (a person) and asks the requester. Without the validator, Tiko moves an early close back within seconds, labels it `tiko-agent-closed` (an app account) or `tiko-closed-early` (a person), and asks the requester.
2. **The person who asked answers in the portal.** On the portal home, a *Waiting for you* box lists every request of theirs that someone says is done, each with **Yes, it's sorted** and **Not yet** right there, no need to open each one; the same buttons are on the request page, with its reference, who did each step and when, and who has it now and for how long. **Yes, it's sorted** closes it. **Not yet** sends it straight back with a reason and counts the attempt. Steps that are theirs show **I've done this**.
3. **The lead sees whose "done" held up.** The Overview counts closes by AI agents and bots and how many of them the requester confirmed or sent back, closes the requester confirmed, requests sent back, and requests that closed with nobody answering.

**Who it's for:** internal service desks (IT, People, Facilities, Finance, Legal), and outsourced or managed service teams whose customers should confirm the work. Most useful to small teams with nobody whose job is chasing.

| | Without Tiko | With Tiko |
|---|---|---|
| Who can close a request | Anyone with the Done transition, automation rules, bots and AI agents too | Only the person who asked; Jira refuses everyone else |
| Checking an agent's "done" | Trust it, or ask another AI (research: judges can't reliably tell) | The person who asked says yes or not yet |
| "Not yet" | A new request, or a reply nobody reads after close | The same request goes straight back, attempt counted |
| What the lead sees | Issues resolved | Closes by AI agents and bots, how many held up, how many came back |

![The person who asked confirms in the portal](docs/img/portal-confirm-steps.png)

*All screenshots are from a real Jira site with synthetic data (Maple & Co. is a fictional company). One admin account plays every role on our test site, so the same name appears on every step.*

## What Jira already does, and what Tiko adds
Tiko doesn't replace Jira's own ways to close a request. It covers the one they leave open: someone other than the person who asked, now often an AI agent, saying it's done.

| Jira already has | What it leaves open | What Tiko adds |
|---|---|---|
| Customers can resolve their own request in the portal | Anyone else can still close it: a teammate, an automation rule, an AI agent | Jira refuses everyone else's close until the person who asked says yes |
| Auto-close after a few days waiting for the customer | Silence is counted as resolved, mixed in with real fixes | Silence is counted as *Closed, not confirmed*, apart from confirmed requests |
| A satisfaction survey once a request is resolved | It asks after the close; "not fixed" reopens nothing | It asks before the close; *Not yet* sends it straight back |
| A workflow condition that lets only the reporter make a transition | The team can't mark it done at all, and nobody asks the customer | The team or an agent says done, the person who asked is asked, and the close opens only for their yes |

**Build with context:** the context an AI agent doesn't have is whether the person who asked is actually sorted. Tiko puts that answer into Jira, where the agent, the team and the lead can all see it.

## Also included
The close rule above is the point. Around it, Tiko also helps get a request to done, so nobody has to chase. These are extras, not the entry:
- **Hand-offs:** each Done hands the next step to its owner with an @mention; a stuck step nudges its owner, then the service desk lead; **Make it a rush** tells the next person it's coming.
- **Routing** from one sentence (portal, email or Rovo) to IT, People, Finance, Legal, Facilities or General, by rules that spend no AI credits. Load 18 example requests from Settings.
- **Processes** a team writes once in a form ("Priya joins on Monday" → five steps for IT, Facilities and People), handed from step to step, with a **rush lane**.
- **Contract checks** for legal teams: Tiko's Rovo agent reads a .docx contract against the team's own checks, quotes what it relied on and translates it into English and Chinese. The legal team decides; the person who asked still confirms.

## Questions a service desk will ask

**"Requesters don't answer. Will requests stay open forever?"**
No. Tiko reminds them once a day, twice by default (both are in Settings). If they still don't answer, Tiko closes the request itself and marks it **Closed, not confirmed** (stage `closed_unconfirmed`). It is counted apart from requests the person confirmed, so the queue doesn't pile up and the lead can still see which "done"s nobody checked.

**"We're measured on time to resolution."**
Tiko doesn't replace that number. It adds one next to it: of the requests marked done, how many the person who asked actually confirmed, and how many came back. A fast close that comes back isn't fast.

**"What if a requester keeps saying 'not yet' for something out of scope?"**
Every "not yet" is recorded with its reason and counted as a new attempt, so the lead sees a pattern. For work where the team, not the requester, should have the last word, use a process signed off by a lead: then the lead closes it. There is no one-click override for the team yet.

**"Whoever closes it owns it. Why give that to the requester?"**
The team still does the work and says when it's done; the requester only says whether it's sorted. What Tiko mainly stops is an AI agent, a bot or a rule having the last word with nobody checking. People who close early are asked about too, and a requester who never answers doesn't block anyone (see above).

**"Can't an admin already restrict Done to the reporter?"**
Yes, with a workflow condition. But then nobody else can even press Done, nobody asks the requester, a "not yet" doesn't go back to the right person, and nothing is counted. Tiko keeps Done for the team and the agent, turns their "done" into a question for the person who asked, and records the answer.

## Background
- Every service desk has the same gap: a request is closed when the *assignee* says it's done. Nobody asks the person who raised it.
- Service desk teams have asked Atlassian for this for years: letting the customer accept a resolution before it closes was first asked in 2013 ([JSDCLOUD-53](https://jira.atlassian.com/browse/JSDCLOUD-53)). Atlassian's answer (2016) was portal buttons for workflow transitions, which an admin wires into each workflow by hand. Making the customer give a reason when closing has 532 votes, open since 2017 ([JSDCLOUD-4922](https://jira.atlassian.com/browse/JSDCLOUD-4922)). Tiko works with any workflow as it is, confirms playbooks step by step, and adds one optional validator that makes Jira itself refuse an early close by a person, a bot or an AI agent.
- Routing uses rules and spends no AI credits. Rovo runs only when someone asks for a contract check.

- Testing guide for judges: [docs/JUDGES.md](docs/JUDGES.md)
- MCP skill for other agents (how to work with the close rule, never around it): [skill.md](skill.md)
- Lifecycle logic: `src/lib/flow.js` (pure; 39 of the 69 tests are in `test/flow.test.js`: `npm test`)
- Check it in one minute without installing: `npm install && npm run demo` runs the 18 examples, a requester saying "not yet", a playbook, an AI agent trying to close a request early, a team's own process handed from step to step with a stuck step nudged and then made a rush, and routing on 200 labelled requests the rules were not written from
- Routing on requests it has never seen: 69 of 100 to the right team, 16 to the desk for a person, 15 to the wrong team ([docs/CLAIMS.md](docs/CLAIMS.md), `node tools/routing.mjs --misses`)
- Data is stored only in Forge KVS and Jira (Runs on Atlassian). All demo data is synthetic (Maple & Co. is a fictional company).
