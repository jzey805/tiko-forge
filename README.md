# Tiko: an AI agent can say it's done. Only the person who asked can close it.

[![test](https://github.com/jzey805/tiko-forge/actions/workflows/test.yml/badge.svg)](https://github.com/jzey805/tiko-forge/actions/workflows/test.yml)

On our test site, Atlassian's own AI agent worked a request: *"VPN won't connect and I have a client call at 9 tomorrow."* Its last step was "Close the resolved request". **Jira refused.** Tiko asked the person who raised it, they pressed **Yes, it's sorted**, and only then did it close.

That is the whole idea. Tiko makes **Jira itself refuse to close a request until the person who asked says it's sorted**, whoever pressed Done: a person, an automation rule, a bot or an AI agent.

- **It isn't an approval.** An approval asks "may we do this?" before the work. Tiko asks "did it work?" after it, and only the person who asked can answer.
- **Every answer goes on the agent's report card.** The lead sees, for each AI agent, bot or rule, how often it said "done", how often the person who asked agreed, and how often it was sent back. **Agents shouldn't grade their own homework.**

**▶ Watch the demo (2:42):** [youtu.be/Rm-QwrROOPA](https://youtu.be/Rm-QwrROOPA)

**If the requester never answers, nothing piles up.** Tiko reminds them once a day, twice by default, then closes the request itself and marks it **Closed, not confirmed**, counted apart from the ones a person confirmed.

**Install link and a 10-minute testing guide:** [docs/JUDGES.md](docs/JUDGES.md) · **Every claim and its evidence:** [docs/CLAIMS.md](docs/CLAIMS.md) · Forge app for Jira Service Management, Rovo agent and MCP tools · Codegeist 2026, Apps for Business Teams

![Jira refuses an early close](docs/img/jira-refuses-early-close.png)
*A real Jira site with Tiko's validator on: the close is refused until the person who asked confirms it. The same happens through the REST API, which is how automation rules, bots and AI agents close requests. We checked it with a Jira automation rule: its audit log shows the refusal.*

**Tested with Atlassian's own AI agent.** In the VPN request above, the agent was Atlassian's Request Resolver. When Jira refused its close, it paused itself: *"Closing HELP-65 failed because only the requester (Jzee) can transition it to Done."* Tiko named Request Resolver as the closer, asked the requester in the portal, and the request closed only when they pressed **Yes, it's sorted**. We then ran it on five more requests in autonomous mode: it tried to close three of them, and Jira refused all three. **4 closes tried, 4 refused, 4 caught by Tiko**; 600 Rovo credits in all; details and screenshots in [CLAIMS](docs/CLAIMS.md). **And on someone else's site:** another Codegeist entrant added the validator to their own workflow and pressed **Let a bot try**: *“Jira refused: it stayed open in Waiting for customer, labelled tiko-agent-closed, and Tiko’s comment told the requester what happened and asked them.”* (Sam4, Modelpin, [on the developer community](https://community.developer.atlassian.com/t/104767/4), 14 Dec 2026). A second entrant ran sections 1 to 6 of the testing guide on their own site, without the validator, so there Tiko moved the bot's close back instead of Jira refusing it: *“Everything in ‘What you should see at the end’ matched: the payslip request ended Confirmed by requester on attempt 2, and the kitchen tap stayed Waiting for requester after the bot close.”* (Kyungjoo Kim, [on the developer community](https://community.developer.atlassian.com/t/104767/5), 17 Dec 2026).

![Request Resolver's close refused by Jira](docs/img/request-resolver/2-refused.jpg)

**At scale, with a rule as the agent.** A Jira automation rule, acting like an AI agent, pressed Done on 20 requests raised by three different portal customers. Jira refused all 20, and Tiko asked each of the three. 13 said yes and only then closed; 7 said not yet, with a reason, and went straight back to the team as attempt 2. **Without Tiko, all 20 closes would have stood, those 7 included, and nothing in Jira would show which 7.** With it, `labels = tiko-agent-closed AND labels = tiko-confirmed` lists exactly the 13 that held up. Which 7 said not yet was scripted by us, and the agent was a rule: the run shows what happens to an agent's wrong "done", not how often agents are wrong. Details: [CLAIMS](docs/CLAIMS.md).

## Why this matters now
- **AI agents close requests on their own.** Atlassian's Request Resolver went GA in April 2026; in autonomous mode "Rovo takes the lead on resolving all incoming requests" ([Atlassian](https://community.atlassian.com/forums/discussion/3214779/request-resolver-is-now-ga)).
- **An agent's "done" is often not done.** In a 2026 study of AI customer-service agents in simulation (airline, retail, telecom), when the agent failed it still claimed success in **45–48% of those failures**. In the one setting where the user could also check the result, that fell to 3%; the author calls this an observation, not yet proof. Asking another AI to judge didn't help: no judge set-up beat AUROC 0.65 ([arXiv 2606.09863](https://arxiv.org/abs/2606.09863)).
- **It happens in real support.** In April 2026 a large social network's support bot reportedly told a creator it had escalated his case and gave him a case number; asked, it said it had generated a fake case ID and never created a ticket ([KIRO 7](https://www.kiro7.com/news/local/customer-service-bot-said-it-filed-this-mans-help-ticket-then-admitted-lying/WT4YH74JXBDR3IWNTRLPACNEBY/)). In July 2026 an online retailer shut down its AI email agent after it confidently confirmed a price that was wrong ([SmartCompany](https://www.smartcompany.com.au/retail/who-gives-a-crap-suspends-ai-agent-email-error-prices-would-double/)). Atlassian Community users describe agents that "always said it did it, but never does it" ([Atlassian Community](https://community.atlassian.com/forums/discussion/3215367)).
- **People close too early too.** On Apache's public Jira, **920 of the 29,917 issues resolved in 2025 (3.1%) were later reopened**; in a sample of 227 reopened bugs, half were reopened by the same person who had closed them, a median of 3.9 days later. (Reproduce it: JQL `resolved >= 2025-01-01 AND resolved < 2026-01-01 AND status WAS Reopened` on issues.apache.org.) An agent closing hundreds a day makes those early closes invisible.

## What Tiko does
**One rule:** someone says it's done (the assignee, a rule, a bot or an AI agent) → **Jira refuses the close** → Tiko asks the person who asked → **Yes, it's sorted** closes it · **Not yet** sends it straight back to the team, attempt 2.

1. **Jira refuses the early close.** Tiko ships a workflow validator, *Only the requester closes it*. On the Done transition, Jira refuses to close a request Tiko tracks, in the UI or through the API, until the requester confirms. A refused close still counts as someone saying "done": within five minutes Tiko labels it `tiko-agent-closed` (an app account) or `tiko-closed-early` (a person) and asks the requester. Without the validator, Tiko moves an early close back within seconds, labels it `tiko-agent-closed` (an app account) or `tiko-closed-early` (a person), and asks the requester.
2. **The person who asked answers in the portal.** On the portal home, a *Waiting for you* box lists every request of theirs that someone says is done, each with **Yes, it's sorted** and **Not yet** right there, no need to open each one; the same buttons are on the request page, with its reference, who did each step and when, and who has it now and for how long. **Yes, it's sorted** closes it. **Not yet** sends it straight back with a reason and counts the attempt.
3. **The lead sees whose "done" held up.** The **AI report card** on the Overview has one row for each AI agent, bot or rule: how often it said "done", how often Jira refused, how many the person who asked confirmed or sent back, and how many nobody answered. Silence never counts as a yes, and people are not graded. The Overview also counts closes the requester confirmed, requests sent back, and requests that closed with nobody answering.

**Who it's for:** small and mid-sized teams on Jira Service Management (IT, People, Facilities, Finance, Legal) that are starting to let AI agents or rules close requests, with nobody whose job is chasing. A large company can have its admins build approval steps; Tiko gives a small team that check with one app and one workflow rule. Today it follows one service project per site, so it isn't ready for a company running dozens.

| | Without Tiko | With Tiko |
|---|---|---|
| Who can close a request | Anyone with the Done transition, automation rules, bots and AI agents too | Only the person who asked; Jira refuses everyone else |
| Checking an agent's "done" | Trust it, or ask another AI (research: judges can't reliably tell) | The person who asked says yes or not yet |
| "Not yet" | A new request, or a reply nobody reads after close | The same request goes straight back, attempt counted |
| What the lead sees | Issues resolved | A report card for each AI agent, bot or rule: how many "done"s held up, how many came back |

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

**Elsewhere, AI checks AI.** Zendesk, announcing "verified resolutions" at Relate 2026, describes it this way: the agent "first confirms that it has resolved the interaction, and then a dedicated evaluation model checks its homework" ([diginomica](https://diginomica.com/zendesk-relate-2026-zendesk-prepares-outcome-based-future-built-verified-resolutions), 19 May 2026; Zendesk's own blog adds rule checks and some manual review). None of these sources says the customer confirms. Tiko asks the person who asked instead: in the research above, no AI judge set-up beat AUROC 0.65 at telling a false "done" from a real one.

**Build with context:** the context an AI agent doesn't have is whether the person who asked is actually sorted. Tiko puts that answer into Jira, where the agent, the team and the lead can all see it.

## Also in the box
The close rule is the entry. So that nobody has to chase on the way to it, Tiko also routes a one-sentence request to the right team by rules (no AI credits), hands multi-step requests from owner to owner with nudges, and runs a legal team's contract checks through its Rovo agent. Each of these ends the same way: the request closes only when the person who asked says yes. They are optional extras in the [testing guide](docs/JUDGES.md#optional-extras-not-needed-to-judge-the-close-rule), with their evidence in [CLAIMS](docs/CLAIMS.md).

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

- Testing guide for judges: [docs/JUDGES.md](docs/JUDGES.md)
- MCP skill for other agents (how to work with the close rule, never around it): [skill.md](skill.md)
- Lifecycle logic: `src/lib/flow.js` (pure; 43 of the 84 tests are in `test/flow.test.js`: `npm test`)
- Check it in one minute without installing: `npm install && npm run demo` runs an AI agent trying to close a request early, a requester saying "not yet" and then "yes", and the extras, in memory
- Data is stored only in Forge KVS and Jira (Runs on Atlassian). All demo data is synthetic (Maple & Co. is a fictional company).
