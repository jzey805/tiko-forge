# Tiko: keep chat for ideas. Tiko handles "where is it?"

[![test](https://github.com/jzey805/tiko-forge/actions/workflows/test.yml/badge.svg)](https://github.com/jzey805/tiko-forge/actions/workflows/test.yml)

A team writes its process down once. Someone says what they need in one sentence, and Tiko hands each step to whoever's turn it is, nudges the one that's stuck, and lets nobody skip the line, not a person, a bot or an AI agent, until the person who decides says it's done. Chat stays for ideas; nobody has to ask "where is it?".

- **One sentence starts the team's own process.** "Pitch for the Northwind spring campaign" becomes kick-off → three ideas → budget → proposal → sign-off, each with an owner. Teams write the steps in a form, not in a workflow editor.
- **Every step knows whose turn it is.** When a step is done, Tiko assigns the next person and @mentions them. A requester's own step shows up on the portal with an **I've done this** button.
- **Stuck steps get a nudge, not a chat thread.** After 24 hours (you choose) the owner is reminded; from the second time, the service desk lead too.
- **A rush lane.** Urgent requests, or any request someone marks **Make it a rush**, tell the next person it's coming before it reaches them, and a waiting step is nudged after 4 hours instead of 24. Like a late passenger's rush tag: every next desk knows, and nobody has to phone ahead.
- **Nobody skips the line, AI included.** A workflow validator Tiko ships makes Jira refuse an early close by a person, an automation rule, a bot or an AI agent such as Request Resolver.

**What Jira already does, and what Tiko adds.** Workflows and Automation can assign and comment on a transition, and a scheduled rule can chase old issues. Tiko is the part teams would otherwise build rule by rule, plus what rules can't do:

| | Jira workflows and Automation | Tiko |
|---|---|---|
| Writing a process | An admin builds a workflow, sub-tasks or rules for each one | A team fills in a form: steps, owners, who signs off |
| Starting it | The requester picks the right request type and fills its fields | One sentence on the portal, by email or to Rovo; Tiko recognises the process |
| The requester's own steps | Done in chat or by email, invisible to Jira | On the portal, with a button, in order |
| Whose turn | One rule per transition | Built in: each Done hands to the next step's owner with an @mention |
| A stuck step | A scheduled JQL rule per project | Per step: the owner, then the lead, and a "Stuck now" list |
| Something becomes urgent half-way | Someone phones or messages each next person | **Make it a rush**: the person with the step now and the one after it are told, and nudges come sooner |
| Who can finish it | Anyone with the Done transition, bots and AI agents too | Only the person who decides; Jira refuses everyone else |
| What the lead sees | Issues resolved | Hand-offs nobody had to ask for, stuck steps, closes the requester confirmed, closes by AI agents and bots |

**Install link and a 10-minute testing guide:** [docs/JUDGES.md](docs/JUDGES.md) · **Every claim and its evidence:** [docs/CLAIMS.md](docs/CLAIMS.md) · Forge app for Jira Service Management, Rovo agent and MCP tools · Codegeist 2026, Apps for Business Teams

![A client campaign handed from step to step](docs/img/handoff-steps.png)
*A real Jira site: a five-step "Client campaign" process a team wrote in Settings. Each Done passed the request to the next person with an @mention; nobody asked where it was. The lead's sign-off closed it.*

![Jira refuses an early close](docs/img/jira-refuses-early-close.png)
*A real Jira site with Tiko's validator on: the close is refused until the person who asked confirms it. The same happens through the REST API, which is how agents and bots close requests.*

| A built-in process splits one sentence into steps | The requester confirms each step | Rovo checks a contract against the legal team's list |
|---|---|---|
| ![Playbook steps](docs/img/playbook-steps.png) | ![Portal confirmation](docs/img/portal-confirm-steps.png) | ![Contract check](docs/img/contract-check.png) |

**Why:** Atlassian's survey of 12,000 knowledge workers found that teams waste 25% of their time just searching for answers ([State of Teams 2025](https://www.atlassian.com/blog/state-of-teams-2025)). Chat should be for ideas, not for chasing.

**Why now:** Atlassian's Request Resolver went GA in April 2026; in autonomous mode "Rovo takes the lead on resolving all incoming requests" ([Atlassian](https://community.atlassian.com/forums/discussion/3214779/request-resolver-is-now-ga)). Users report agents that "always said it did it, but never does it" ([Atlassian Community](https://community.atlassian.com/forums/discussion/3215367)). **Agents shouldn't grade their own homework.**

**Build with context:** Tiko gives every team in Jira Service Management the context their chat keeps asking for: where the work is, whose turn it is, and whether the person who decides says it's done.

Employees say what they need in one sentence: on the portal, by email, or to the Rovo agent. Tiko works out the team (IT, People/HR, Finance, Legal, Facilities), the kind of request and the urgency, then assigns it. Whoever handles it, a person or an AI agent, presses **Done**. **The request does not close until the person who asked confirms it.** "Not yet" sends it straight back.

## Examples (built into the app: Settings → Load example requests)
| Team | Someone says… | Closed only when… |
|---|---|---|
| IT | "VPN won't connect and I have a client call at 9 tomorrow" | the employee is connected |
| People / HR | "New starter joins on Monday and has no laptop or badge yet" | the hiring manager says everything is ready |
| People / HR | "My payslip is missing last month's overtime" | the employee says the pay is right |
| Finance | "Please reimburse my taxi receipts from the Melbourne trip" | the money arrives |
| Legal | "Can legal review this customer contract before Friday?" | the account owner has the redline |
| Facilities | "The screen in meeting room 3 won't turn on" | the person who booked the room says it works |

## Repeated work, done once
- **Contract checks.** A legal team writes its checks down once (parties and addresses, amounts match, term and renewal, governing law, confidentiality, liability, termination, signatures). Tiko's Rovo agent reads every contract that comes in against them, quotes what it relied on, and translates it into English and Chinese, for contracts written in Arabic, Chinese or any other language. The legal team decides; the requester confirms.
- **Playbooks.** "Priya joins on Monday" becomes five steps for IT, Facilities and People, each confirmed separately.
- **Closed too early.** Tiko ships a Jira workflow validator, *Only the requester closes it*. With it on the Done transition, Jira itself refuses to close a request Tiko tracks, in the UI or through the API, so a person, an automation rule, a bot or an AI agent can't close it until the requester confirms. Without it, Tiko moves an early close back and asks the requester.

## Why
- Every service desk has the same gap: a request is closed when the *assignee* says it's done. Nobody asks the person who raised it.
- Service desk teams have asked Atlassian for this for years: letting the customer accept a resolution before it closes was first asked in 2013 ([JSDCLOUD-53](https://jira.atlassian.com/browse/JSDCLOUD-53)). Atlassian's answer (2016) was portal buttons for workflow transitions, which an admin wires into each workflow by hand. Making the customer give a reason when closing has 532 votes, open since 2017 ([JSDCLOUD-4922](https://jira.atlassian.com/browse/JSDCLOUD-4922)). Tiko works with any workflow as it is, confirms playbooks step by step, and adds one optional validator that makes Jira itself refuse an early close by a person, a bot or an AI agent.
- Rovo agents can't read work-item attachments on their own yet ([JRACLOUD-97952](https://jira.atlassian.com/browse/JRACLOUD-97952)), and JSM has no built-in translation. Tiko reads .docx contracts in a Forge action and hands them to its Rovo agent.
- Routing uses rules and spends no AI credits. Rovo runs only when someone asks for a contract check.
- AI agents are now resolving service requests on their own. Someone still has to say "yes, that worked". **Agents shouldn't grade their own homework.**

- Testing guide for judges: [docs/JUDGES.md](docs/JUDGES.md)
- MCP skill: [skill.md](skill.md)
- Lifecycle logic: `src/lib/flow.js` (pure, 57 tests: `npm test`)
- Check it in one minute without installing: `npm install && npm run demo` runs the 18 examples, a requester saying "not yet", a playbook, an AI agent trying to close a request early, a team's own process handed from step to step with a stuck step nudged and then made a rush, and routing on 200 labelled requests the rules were not written from
- Routing on requests it has never seen: 69 of 100 to the right team, 16 to the desk for a person, 15 to the wrong team ([docs/CLAIMS.md](docs/CLAIMS.md), `node tools/routing.mjs --misses`)
- Data is stored only in Forge KVS and Jira (Runs on Atlassian). All demo data is synthetic (Maple & Co. is a fictional company).
