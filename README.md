# Tiko: say it once, closed only when you confirm

**Build with context:** Tiko gives every team in Jira Service Management the context their requests are missing: whether the person who asked says it's actually done.

Employees say what they need in one sentence, in any language: on the portal, by email, or to the Rovo agent. Tiko works out the team (IT, People/HR, Finance, Legal, Facilities), the kind of request and the urgency, then assigns it. Whoever handles it, a person or an AI agent, presses **Done**. **The request does not close until the person who asked confirms it.** "Not yet" sends it straight back.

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
- Service desk teams have asked Atlassian for this for years: letting the customer accept a resolution before it closes was first asked in 2013 ([JSDCLOUD-53](https://jira.atlassian.com/browse/JSDCLOUD-53)). Atlassian's answer (2016) was portal buttons for workflow transitions, which an admin wires into each workflow by hand. Making the customer give a reason when closing has 532 votes, open since 2017 ([JSDCLOUD-4922](https://jira.atlassian.com/browse/JSDCLOUD-4922)). Tiko needs no workflow changes, confirms step by step, and catches closes by people, bots and AI agents.
- Rovo agents can't read work-item attachments on their own yet ([JRACLOUD-97952](https://jira.atlassian.com/browse/JRACLOUD-97952)), and JSM has no built-in translation. Tiko reads .docx contracts in a Forge action and hands them to its Rovo agent.
- Routing uses rules and spends no AI credits. Rovo runs only when someone asks for a contract check.
- AI agents are now resolving service requests on their own. Someone still has to say "yes, that worked". **Agents shouldn't grade their own homework.**
- Facilities is one of the clearest cases. In England, the median social landlord has 76.0% of tenants satisfied with repairs and 73.0% satisfied with how long they take (Tenant Satisfaction Measures 2025/26). Repairs are the most common complaint category at the Housing Ombudsman (Annual Complaints Review 2024-25).

- Testing guide for judges: [docs/JUDGES.md](docs/JUDGES.md)
- MCP skill: [skill.md](skill.md)
- Lifecycle logic: `src/lib/flow.js` (pure, unit tested: `npm test`)
- Data is stored only in Forge KVS and Jira (Runs on Atlassian). All demo data is synthetic (Maple & Co. is a fictional company).
