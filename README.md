# Tiko: an AI agent can say it's done. Only the person who asked can close it.

[![test](https://github.com/jzey805/tiko-forge/actions/workflows/test.yml/badge.svg)](https://github.com/jzey805/tiko-forge/actions/workflows/test.yml)

AI agents now resolve service requests on their own. Tiko makes **Jira itself refuse to close a request until the person who asked says it's sorted**, whoever pressed Done: a person, an automation rule, a bot or an AI agent. Between asking and closing, each step goes to whoever's turn it is, so nobody has to chase. **Agents shouldn't grade their own homework.**

**Install link and a 10-minute testing guide:** [docs/JUDGES.md](docs/JUDGES.md) · **Every claim and its evidence:** [docs/CLAIMS.md](docs/CLAIMS.md) · Forge app for Jira Service Management, Rovo agent and MCP tools · Codegeist 2026, Apps for Business Teams

![Jira refuses an early close](docs/img/jira-refuses-early-close.png)
*A real Jira site with Tiko's validator on: the close is refused until the person who asked confirms it. The same happens through the REST API, which is how automation rules, bots and AI agents close requests. We checked it with a Jira automation rule: its audit log shows the refusal.*

## Why this matters now
- **AI agents close requests on their own.** Atlassian's Request Resolver went GA in April 2026; in autonomous mode "Rovo takes the lead on resolving all incoming requests" ([Atlassian](https://community.atlassian.com/forums/discussion/3214779/request-resolver-is-now-ga)).
- **An agent's "done" is often not done.** In a 2026 study of AI customer-service agents in simulation (airline, retail, telecom), when the agent failed it still claimed success in **45–48% of those failures**. In the one setting where the user could also check the result, that fell to 3%; the author calls this an observation, not yet proof. Asking another AI to judge didn't help: no judge set-up beat AUROC 0.65 ([arXiv 2606.09863](https://arxiv.org/abs/2606.09863)).
- **It happens in real support.** In April 2026 a large social network's support bot reportedly told a creator it had escalated his case and gave him a case number; asked, it said it had generated a fake case ID and never created a ticket ([KIRO 7](https://www.kiro7.com/news/local/customer-service-bot-said-it-filed-this-mans-help-ticket-then-admitted-lying/WT4YH74JXBDR3IWNTRLPACNEBY/)). In July 2026 an online retailer shut down its AI email agent after it confidently confirmed a price that was wrong ([SmartCompany](https://www.smartcompany.com.au/retail/who-gives-a-crap-suspends-ai-agent-email-error-prices-would-double/)). Atlassian Community users describe agents that "always said it did it, but never does it" ([Atlassian Community](https://community.atlassian.com/forums/discussion/3215367)).
- **People close too early too.** On Apache's public Jira, **920 of the 29,917 issues resolved in 2025 (3.1%) were later reopened**; in a sample of 227 reopened bugs, half were reopened by the same person who had closed them, a median of 3.9 days later. (Reproduce it: JQL `resolved >= 2025-01-01 AND resolved < 2026-01-01 AND status WAS Reopened` on issues.apache.org.) An agent closing hundreds a day makes those early closes invisible.

## What Tiko does
1. **Jira refuses the early close.** Tiko ships a workflow validator, *Only the requester closes it*. On the Done transition, Jira refuses to close a request Tiko tracks, in the UI or through the API, until the requester confirms. A refused close still counts as someone saying "done": within five minutes Tiko labels it `tiko-agent-closed` (an app account) or `tiko-closed-early` (a person) and asks the requester. Without the validator, Tiko moves an early close back within seconds, labels it `tiko-agent-closed` (an app account) or `tiko-closed-early` (a person), and asks the requester.
2. **The person who asked answers in the portal.** On the portal home, a *Waiting for you* box lists every request of theirs that someone says is done, each with **Yes, it's sorted** and **Not yet** right there, no need to open each one; the same buttons are on the request page, with its reference, who did each step and when, and who has it now and for how long. **Yes, it's sorted** closes it. **Not yet** sends it straight back with a reason and counts the attempt. Steps that are theirs show **I've done this**.
3. **The lead sees whose "done" held up.** The Overview counts closes by AI agents and bots and how many of them the requester confirmed or sent back, closes the requester confirmed, requests sent back, and requests that closed with nobody answering.
4. **Between asking and closing, nobody chases.** One sentence on the portal, by email or to Rovo starts the team's own process (written in a form, not a workflow editor). Each Done hands the next step to its owner with an @mention; a stuck step nudges its owner, then the service desk lead; **Make it a rush** tells the next person it's coming and nudges after 4 hours.

**Who it's for:** internal service desks (IT, People, Facilities, Finance, Legal), and outsourced or managed service teams whose customers should confirm the work. Most useful to small teams with nobody whose job is chasing.

**Tested with three requesters.** A Jira automation rule tried to close 20 requests raised by three different portal customers. Jira refused all 20; Tiko asked each requester, who answered in the portal (19 with the buttons, 1 by replying to the email-style comment): 13 confirmed, 7 sent back. `labels = tiko-agent-closed AND labels = tiko-confirmed` now lists exactly the agent closes that held up. (Answers scripted, agent simulated by a rule; details in [CLAIMS](docs/CLAIMS.md).)

| | Without Tiko | With Tiko |
|---|---|---|
| Who can close a request | Anyone with the Done transition, automation rules, bots and AI agents too | Only the person who asked; Jira refuses everyone else |
| Checking an agent's "done" | Trust it, or ask another AI (research: judges can't reliably tell) | The person who asked says yes or not yet |
| "Not yet" | A new request, or a reply nobody reads after close | The same request goes straight back, attempt counted |
| What the lead sees | Issues resolved | Closes by AI agents and bots, how many held up, how many came back |
| Whose turn | One Automation rule per transition | Built in: each Done hands to the next owner with an @mention |
| A stuck step | A scheduled JQL rule per project | Per step: the owner, then the lead, and a "Stuck now" list |

| The requester confirms each step | A team's own process, handed from step to step | One sentence becomes a built-in process |
|---|---|---|
| ![Portal confirmation](docs/img/portal-confirm-steps.png) | ![A client campaign handed from step to step](docs/img/handoff-steps.png) | ![Playbook steps](docs/img/playbook-steps.png) |

*All screenshots are from a real Jira site with synthetic data (Maple & Co. is a fictional company). One admin account plays every role on our test site, so the same name appears on every step.*

**Build with context:** the context an AI agent doesn't have is whether the person who asked is actually sorted. Tiko puts that answer into Jira, where the agent, the team and the lead can all see it.

## More it does
### Examples (built into the app: Settings → Load example requests)
| Team | Someone says… | Closed only when… |
|---|---|---|
| IT | "VPN won't connect and I have a client call at 9 tomorrow" | the employee is connected |
| People / HR | "New starter joins on Monday and has no laptop or badge yet" | the hiring manager says everything is ready |
| People / HR | "My payslip is missing last month's overtime" | the employee says the pay is right |
| Finance | "Please reimburse my taxi receipts from the Melbourne trip" | the money arrives |
| Legal | "Can legal review this customer contract before Friday?" | the account owner has the redline |
| Facilities | "The screen in meeting room 3 won't turn on" | the person who booked the room says it works |

### Repeated work, done once
- **Contract checks.** A legal team writes its checks down once (parties and addresses, amounts match, term and renewal, governing law, confidentiality, liability, termination, signatures). Tiko's Rovo agent reads every contract that comes in against them, quotes what it relied on, and translates it into English and Chinese, for contracts written in Arabic, Chinese or any other language. The legal team decides; the requester confirms.
- **Playbooks.** "Priya joins on Monday" becomes five steps for IT, Facilities and People, each confirmed separately.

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
- Rovo agents can't read work-item attachments on their own yet ([JRACLOUD-97952](https://jira.atlassian.com/browse/JRACLOUD-97952)), and JSM has no built-in translation. Tiko reads .docx contracts in a Forge action and hands them to its Rovo agent.
- Routing uses rules and spends no AI credits. Rovo runs only when someone asks for a contract check.

- Testing guide for judges: [docs/JUDGES.md](docs/JUDGES.md)
- MCP skill: [skill.md](skill.md)
- Lifecycle logic: `src/lib/flow.js` (pure, 66 tests: `npm test`)
- Check it in one minute without installing: `npm install && npm run demo` runs the 18 examples, a requester saying "not yet", a playbook, an AI agent trying to close a request early, a team's own process handed from step to step with a stuck step nudged and then made a rush, and routing on 200 labelled requests the rules were not written from
- Routing on requests it has never seen: 69 of 100 to the right team, 16 to the desk for a person, 15 to the wrong team ([docs/CLAIMS.md](docs/CLAIMS.md), `node tools/routing.mjs --misses`)
- Data is stored only in Forge KVS and Jira (Runs on Atlassian). All demo data is synthetic (Maple & Co. is a fictional company).
