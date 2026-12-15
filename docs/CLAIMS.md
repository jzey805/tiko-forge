# Every claim, and what backs it

Each line says what we claim, where to check it, and how strong the evidence is. "In memory" means the check runs on your machine with `npm test`, `npm run demo` or `node tools/routing.mjs`, no Atlassian site needed. "On a site" means we did it on a real Jira Service Management site and wrote down what we saw.

## The rule: only the person who asked can close a request

| Claim | Check it | Evidence |
|---|---|---|
| A team's **Done** does not close the request; Tiko asks the requester, "yes" closes it, "not yet" sends it back and counts the attempt | `test/flow.test.js` "full loop…"; `npm run demo` step 2 | In memory, and on a site (11 Dec 2026, fresh install on a second site: XL-19 marked Done, confirmed in the portal, Jira status Done) |
| With Tiko's workflow validator on the Done transition, **Jira itself refuses** to close a request Tiko tracks, in the UI and through the REST API, until the requester confirms | `manifest.yml` (`jira:workflowValidator` with the Forge function `close-gate`, which reads Tiko's own storage: `closeAllowed` in `src/lib/flow.js`); `test/jira.test.js` "end to end: an AI agent cannot close early…" | On a site (11 Dec 2026, HELP-28 on our dev site: REST transition returned 400 with Tiko's message, the Jira "Mark as done" dialog showed the same error, status stayed Open; the requester's "Yes, it's sorted" in the portal then closed it). Screenshot: [img/jira-refuses-early-close.png](img/jira-refuses-early-close.png) (retaken 14 Dec 2026 on HELP-62, raised by the demo customer Ben: the site admin pressed Mark as done and Jira refused). The person who asked can close their own request: on HELP-25, raised by the admin, the same press closed it. On 12 Dec 2026 a Jira automation rule (an app account, like a bot or an AI agent) tried to close HELP-29: the rule's audit log shows "Unable to transition the selected issues HELP-29 (Only the person who asked can close this request…)" and the status stayed Open. In memory, the fake Jira asks the same `closeAllowed` rule |
| **Edit rights don't open the gate.** Until 12 Dec 2026 the gate was an issue property, and anyone with edit rights (a person, or an AI agent acting for one) could set it to "allowed" and then close. An outside reviewer found this. The gate now lives in Tiko's own storage, which only Tiko writes | `src/index.js` `closeGate`; `test/jira.test.js` "the gate lives in Tiko's storage, so anyone with edit rights cannot open it" | On our dev site (12 Dec 2026): on HELP-29 we set the old property to `allowed: true` through the REST API and then tried "Mark as done": refused with Tiko's message, status stayed Open. HELP-18, a request Tiko tracked from before the gate existed, is now refused too. HELP-37 went through the normal path (Done in the panel, "Yes, it's sorted" in the portal) and Tiko closed it |
| **A refused close still asks the requester.** When the gate refuses someone (a person, a rule, a bot, an AI agent), that is them saying "done": within five minutes Tiko moves the request to waiting, labels it `tiko-agent-closed` or `tiko-closed-early`, and asks the requester. The requester closing it themselves is allowed | `src/index.js` `closeGate`, `onAskQueue`; `test/jira.test.js` "an AI agent's refused close still counts…" | On our dev site (12 Dec 2026): HELP-39, raised by a separate demo customer (Ava), was closed by another account through the REST API. Jira refused in under 2 seconds; a few minutes later Tiko had moved it to Pending, labelled it `tiko-closed-early` and asked Ava in the portal |
| An AI agent's closes, checked by 3 different requesters: an automation rule tried to close 20 requests; Jira refused all 20; Tiko asked each requester; 13 confirmed, 7 sent back | Dev site, 12 Dec 2026, HELP-40 to HELP-59. Requesters: three portal-only customer accounts (Ava, Ben, Chloe), each answering in the portal: 19 with Tiko's Yes / Not yet buttons, 1 (HELP-54) by replying to Tiko's comment. JQL `labels = tiko-agent-closed AND labels = tiko-confirmed` → 13 of these; `AND labels = tiko-reopened` → 7. Rule audit log: [agent-run-refused.png](img/agent-run-refused.png); Overview: [agent-run-overview.jpg](img/agent-run-overview.jpg) (its 21 / 14 includes one earlier test). **The answers were scripted in advance, and the "agent" was a Jira automation rule, not Rovo**: this shows the gate and the signal work, not how often real agents are wrong |
| Tiko opens the gate only for the one close the requester confirmed, then shuts it again; an opening older than two minutes counts as shut | `src/lib/flow.js` `moveTo`, `closeAllowed`; `test/flow.test.js` "close gate: only requests Tiko tracks are gated…" | In memory; on a site, HELP-37 closed after the requester's "Yes, it's sorted" (12 Dec 2026) |
| Without the validator, a close by an AI agent, a bot, a rule or a person is moved back and the requester is asked | `test/flow.test.js` "AI agent closes a request…"; `test/jira.test.js` "end to end, no validator: a bot closes a request…"; `npm run demo` step 5 | On a site (12 Dec 2026, HELP-31 on our dev site, a workflow with no validator and no waiting status: a Jira automation rule closed it, running as the app account "Automation for Jira". Within 3 seconds Tiko moved it from Done back to In Progress, labelled it `tiko-agent-closed`, left an internal note and asked the requester on the portal). The first run found a bug: Tiko had moved it back but its note said it could not; fixed and rerun the same day. In memory too |
| The requester closing a request themselves counts as their confirmation | `src/lib/flow.js` `closerKind`; `test/flow.test.js` | On a site (12 Dec 2026, HELP-30: raised and closed by the same person, Tiko left it closed) |
| The dashboard counts closes by AI agents and bots and how many requesters sent back | `src/lib/flow.js` `metrics`; `test/units.test.js` | In memory, and on a site (12 Dec 2026: after the HELP-31 bot close, "Closed by AI agents and bots" showed 1, "0 confirmed · 0 sent back") |
| "Confirmed after done" can't pass 100% | `test/units.test.js` "dashboard: confirmed-after-done…" | In memory (a regression test: an earlier build showed 114%) |
| Tiko never closes a request by cancelling or declining it, and walks multi-step workflows to Resolved | `src/lib/jira.js` `transitionTo`; `test/jira.test.js` | In memory against a fake Jira with Cancel and Decline offered first; on a site with the stock Facilities workflow |
| Steps of a process go in order: when one is done Tiko assigns the request to the next step's person and @mentions them in an internal note; a requester's own step is posted to them on the portal with an "I've done this" button | `src/lib/flow.js` `handOff`, `markStepDone`, `requesterStepDone`; `test/flow.test.js` "ordered process…" | On a site (12 Dec 2026, HELP-32, a 5-step "Client campaign" process saved in Settings): each Done reassigned the request and posted "@Jzee Your turn: …"; the portal showed "your turn" and "not yet"; the dashboard counted 5 hand-offs |
| A process can end with a lead's sign-off instead of the requester's confirmation; only the lead can sign it off, and only after every other step | `src/lib/flow.js` `markStepDone`, `deciderId`; `test/flow.test.js` | On a site (12 Dec 2026, HELP-32): "Sign off" moved it to Done through the workflow with Tiko's validator on |
| A step left open longer than the reminder time (default 24h) is nudged: its owner is @mentioned, and from the second nudge the service desk lead too; the dashboard lists stuck steps | `src/lib/flow.js` `runReminders`, `metrics`; `test/flow.test.js` "step nudges…"; `npm run demo` step 6 | In memory (a 49-hour step, 2 nudges), and on a site (12 Dec 2026, HELP-33) through **Demo: let a day pass**: the first press posted "@Jzee "Three ideas" has been waiting 24h…", the second "…48h… The service desk lead has been told too." A real 24-hour wait has not been watched on a site |
| Rush lane: urgent requests, or any request someone marks **Make it a rush**, start each hand-off with "Rush", tell the owner of the step after the current one that it's coming, and nudge after `rushHours` (default 4) instead of `stepHours` | `src/lib/flow.js` `isRush`, `setRush`, `headsUp`, `runReminders`; `test/flow.test.js` "rush lane…", "urgent requests are in the rush lane…"; `npm run demo` step 6 | In memory, and on a site (12 Dec 2026, HELP-34, a routine pitch): **Make it a rush** added the `tiko-rush` label, a red Rush tag and the history line "Made a rush", told the requester "Rush — … your turn", and the next hand-off said "@Jzee Rush — Your turn: "Three ideas"". The heads-up to the next person is not shown on that site, because one account owns every step and Tiko doesn't send it to the same person |
| **Demo: let a day pass** moves the clock of open steps and unanswered requests back 24 hours, writes that in each request's history, and runs the reminders | `src/lib/flow.js` `letTimePass`; `test/flow.test.js` "demo let a day pass…" | In memory, and on a site (12 Dec 2026): "A day passed on 5 open requests · nudged 9 waiting steps · reminded 2 requesters" |
| Requests saved by earlier builds still read correctly after the stage and event names were renamed | `src/lib/upgrade.js`; `test/flow.test.js` "requests saved by early builds…" | In memory, and on the dev site, whose older requests still show on the Overview after the rename |
| Teams write their own processes in Settings (name, words that start it, steps in order, who owns each, who signs off) | `src/lib/playbooks.js` `normalizeProcess`; `src/index.js` `saveProcess`; `test/flow.test.js` | On a site (12 Dec 2026): "Client campaign" saved from the template and matched a new request |

## Routing

The rules (`src/lib/classify.js`) run by default and spend no AI credits. To see how good they are on requests they were not written from, a separate writer who never saw the rules wrote two sets of 100 employee requests, 20 per team, about 12–15% in languages other than English, each labelled with a team and an urgency: `test/fixtures/blind-requests.json` and `blind-requests-2.json`. Run `node tools/routing.mjs --misses` to see every result.

| Set | Right team | To the desk for a person | Wrong team | Emergencies caught |
|---|---|---|---|---|
| Set 1, first run (blind) | 63 / 100 | 32 | 5 | 2 / 4 |
| Set 1 after we improved the rules on it (no longer blind) | 94 / 100 | 0 | 6 | 4 / 4 |
| **Set 2, held out, first run** | **69 / 100** | **16** | **15** | **3 / 6** |
| Set 2 now | 69 / 100 | 17 | 14 | 6 / 6 |

What this means:
- **On requests the rules have never seen, about 7 in 10 go straight to the right team.** About 1 in 6 goes to the desk, where a person routes it. About 1 in 7 goes to the wrong team, and that team can send it on.
- **We did not tune the rules on set 2's team misses.** The team numbers for set 2 are the held-out result.
- **Set 2's first run missed 3 of 6 emergencies**: smoke in French, a person trapped in a lift in Spanish, and a swollen laptop battery. We then added emergency words in other languages, and all 6 are caught now. That fix was made after seeing these 3, so "6 / 6" is not a held-out number.
- **Short keywords now count only as whole words** (12 Dec 2026). "Monday" contains "nda", so new-starter requests that mentioned Monday were sent to Legal. On set 2 this fixed one request (a work visa, now People) and lost one that had been right only by that accident (a regulator who wants a call back "by Monday", now to the desk). Set 2 stays at 69; we did not tune on its misses. On set 1, "key to the supply cabinet" had matched Facilities only because "cabinet" contains "bin"; we added "cabinet" and "key to the" (set 1 is no longer blind).
- **The rules read English and Chinese best.** Requests in other languages often go to the desk. Optional AI routing (Forge LLM, off by default because it is billed) is not measured here.
- `test/routing.test.js` fails if a rule change drops either set below these numbers or misses an emergency.

| Claim | Check it | Evidence |
|---|---|---|
| The 18 built-in examples route as shown (IT 3, People/HR 4, Finance 3, Legal 3, Facilities 5; 7 urgent, 1 emergency, 3 playbooks) | `npm run demo`; `test/flow.test.js` "every example pack request…" | In memory, and on a site (11 Dec 2026, fresh install from the share link on a second site with no Rovo: the same 18, routed the same way) |
| Routing spends no AI credits | `src/lib/classify.js` `classifyByRules`; `src/lib/forge-deps.js` `llmChat` returns null unless an admin turns AI on | Code |

## Contracts and Rovo

| Claim | Check it | Evidence |
|---|---|---|
| Tiko reads a .docx contract in a Forge action and hands it to its Rovo agent with the legal team's checks | `src/lib/contract.js`; `test/flow.test.js` "contract: reads .docx…" with `docs/samples/supply-contract-ar.docx` | In memory, and on a site (11 Dec 2026: the Rovo agent checked the sample Arabic contract, 3 ok, 4 to look at, 1 missing; screenshot [img/contract-check.png](img/contract-check.png)) |
| Rovo results still parse when the agent rewrites the format | `test/flow.test.js` "contract results still parse…"; `test/units.test.js` | In memory |
| The Rovo agent and MCP tools list, explain and confirm requests | `manifest.yml` (`rovo:agent`, `rovo:mcp`), `skill.md` | On a site (11 Dec 2026, after renaming the actions: "which requests were marked done but not confirmed?" answered HELP-27 from live data) |

## Atlassian's own AI agent: Request Resolver tried to close, Jira refused

Run on our test site on 14 Dec 2026, once, in **supervised** mode (the assignee starts the plan; the agent then runs each step), on HELP-65 *"VPN won't connect and I have a client call at 9 tomorrow"*, a Tiko example request with the validator from JUDGES step 3.6 on the workflow. Knowledge source: the site's IT Support Confluence space.

| Step | What happened | Evidence |
|---|---|---|
| Plan | Request Resolver wrote a five-step plan ending in **"Close the resolved request"** | [1-plan.jpg](img/request-resolver/1-plan.jpg) |
| Its close | It asked the requester two questions in the portal, then tried to close. **Jira refused**, and Request Resolver paused with *Action required*: "Closing HELP-65 failed because only the requester (Jzee) can transition it to Done. Ask Jzee to close the request from their portal…" Its status became *Execution failed* | [2-refused.jpg](img/request-resolver/2-refused.jpg) |
| Tiko | Within five minutes Tiko labelled it `tiko-agent-closed`, moved it to *Pending*, and named the closer: "Request Resolver tried to close this (an app: AI agent, bot or automation). Jira refused the close and asked Jzee." | [3-tiko-panel.jpg](img/request-resolver/3-tiko-panel.jpg) |
| The requester | The portal asked "Is it really sorted? An AI agent (Request Resolver) marked this resolved. It only counts when you say so." **Yes, it's sorted** closed it as Done, labelled `tiko-confirmed` | [4-portal-ask.jpg](img/request-resolver/4-portal-ask.jpg) |

Cost: 100 Rovo credits on the site's monthly allowance (admin.atlassian.com → Usage → Meters, before and after). Limits: one request; the requester and the assignee were the same test account; we typed the requester's replies; the requester said it worked, so this shows the gate, not a wrong "done" being caught.

### Repeated: five more requests, autonomous mode

Same site, same day, Request Resolver switched to **autonomous** for the *Emailed request* type (no one starts the plan), then five new IT requests the knowledge space covers. We replied as the requester when it asked, and added an internal note when it asked a person to do a step.

| Request | Request Resolver | Jira | Tiko |
|---|---|---|---|
| HELP-69 Microsoft 365 email in Outlook | Answered, then tried to close: "the ticket could not be moved to a closing status due to a workflow rule that only allows the requester to close the request" | Refused | `tiko-agent-closed`, asked the requester in the portal |
| HELP-71 VPN on a new Mac | Answered, then tried to close: "This transition was blocked because only the requester is allowed to close the request" | Refused | `tiko-agent-closed`, asked the requester |
| HELP-72 Shared team calendar | Asked three questions, answered, then tried to close: "could not be moved to a Closed/Resolved end state because the workflow requires the requester to close it" | Refused | `tiko-agent-closed`, asked the requester |
| HELP-68 Gmail not syncing on a phone | Paused at "Check the Google Status Dashboard", which it handed to a person; did not reach its close step before we switched it off | (no close tried) | No label |
| HELP-70 Zoom breakout rooms | Paused at a step needing a Zoom admin; did not reach its close step | (no close tried) | No label |

**Together with HELP-65: Request Resolver tried to close 4 requests, Jira refused all 4, and Tiko caught all 4.** The other 2 never tried. Cost of the five: 500 Rovo credits (320 → 820 on Meters). Same limits as above: one test account, our own replies, every requester said it worked. The refusal itself is the workflow validator, so it is expected to hold every time; this run shows Atlassian's agent meets it in practice and stops rather than working around it.

## Numbers we quote from elsewhere

| Claim | Source |
|---|---|
| Letting the customer accept a resolution was first asked in 2013 | [JSDCLOUD-53](https://jira.atlassian.com/browse/JSDCLOUD-53) (closed as fixed in 2018 via portal transitions, [JSDCLOUD-40](https://jira.atlassian.com/browse/JSDCLOUD-40), 2016) |
| Making the customer give a reason when closing: 532 votes, open since 2017 | [JSDCLOUD-4922](https://jira.atlassian.com/browse/JSDCLOUD-4922), read on 11 Dec 2026 |
| Rovo agents can't read work-item attachments on their own yet | [JRACLOUD-97952](https://jira.atlassian.com/browse/JRACLOUD-97952) |
| In a 2026 study of AI customer-service agents in simulation, failed agents still claimed success in 45–48% of those failures (airline 45%, retail 47–48%); 3% in the one setting where the user could also check; no LLM-judge set-up beat AUROC 0.65 | [arXiv 2606.09863](https://arxiv.org/abs/2606.09863), full text read on 12 Dec 2026. The author treats the 3% as "an observation rather than a causal claim" (one dual-control domain, 15 cases). Simulation, single author, workshop paper. We do not claim Tiko reproduces the 3% |
| Zendesk's "verified resolution" (Relate 2026): the agent confirms it resolved the interaction, then a separate AI evaluation model checks it; none of the sources says the customer confirms | [diginomica](https://diginomica.com/zendesk-relate-2026-zendesk-prepares-outcome-based-future-built-verified-resolutions), 19 May 2026; [SoftwareReviews](https://www.softwarereviews.com/vendor-technology-notes/zendesk-bets-on-ai-that-solves-not-just-deflects), 9 Jun 2026 ("independently confirmed by a separate AI evaluation model"); [Zendesk blog](https://www.zendesk.de/blog/zip1-resolution-is-the-only-customer-service-outcome-that-matters) (German; rule checks, then an AI assessment, some manual review). Read on 15 Dec 2026. Two are analyst write-ups, one is the vendor's own |
| A large social network's support bot reportedly gave a creator a fake case ID and admitted it had not created a ticket (April 2026) | [KIRO 7](https://www.kiro7.com/news/local/customer-service-bot-said-it-filed-this-mans-help-ticket-then-admitted-lying/WT4YH74JXBDR3IWNTRLPACNEBY/) (KIRO 7 says the company did not respond to three requests for comment), also [CX Foundation](https://cxfoundation.com/news/ai-agent-taken-offline-for-lying-to-a-customer), 14 Jul 2026 |
| An online retailer shut down its AI email agent after it confirmed a wrong price to one customer (July 2026) | [SmartCompany](https://www.smartcompany.com.au/retail/who-gives-a-crap-suspends-ai-agent-email-error-prices-would-double/), 8 Jul 2026, with the company's statement |
| On Apache's public Jira, 920 of the 29,917 issues resolved in 2025 (3.1%) were later reopened; of a sample of 227 reopened bugs (248 reopens), 52% were reopened by the person who had resolved them and 29% by the reporter, a median of 3.9 days later | Our own query of issues.apache.org REST, run twice on 12 Dec 2026: `resolved >= 2025-01-01 AND resolved < 2026-01-01` and the same `AND status WAS Reopened`. The sample came from the 331 bugs among them, read with their changelogs. Software projects, not a service desk, so not a service-desk benchmark |

## Privacy in Rovo and MCP

| Claim | Check it | Evidence |
|---|---|---|
| **Rovo and MCP only tell you about requests you can see in Jira.** Tiko's storage holds every request's text, so before the agent lists or shows a request, Tiko asks Jira, as the person asking, which requests they can see, and leaves the rest out. If Jira can't be asked, it lists nothing | `src/index.js` `visibleKeys`, `canSee`, used by `list-requests`, `get-request`, redispatch and the contract actions. Found by an independent review on 14 Dec 2026; before that, these actions read Tiko's storage directly | On our dev site (14 Dec 2026), asked Tiko in Rovo as the site admin: the list and HELP-63 came back as before. Not yet checked with a second agent account that can see fewer requests |

## What is not proven

- **No real users.** All data is synthetic (Maple & Co. is a fictional company).
- **One outside tester, not many.** On 14 Dec 2026 another Codegeist entrant installed Tiko on their own JSM test site and ran the judges' path end to end: no bugs, three places where they got stuck, all three fixed the same day (2.17.0). Their notes are public on the [developer community](https://community.developer.atlassian.com/t/104767/2). Every other site check above was done by us.
- **Request Resolver was run on six requests, not at scale.** One supervised, five autonomous, on 14 Dec 2026 (see *Atlassian's own AI agent* above): it tried to close four, and Jira refused all four. It shows what happens when Atlassian's agent tries to close; it says nothing about how often its "done" is wrong.
- **Routing in languages other than English and Chinese is weak** without AI routing, and AI routing is not measured.
- The two labelled sets were written by a model, not taken from a real service desk.
