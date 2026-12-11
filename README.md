# Xiaolin: say it once, closed only when you confirm

**Build with context:** Xiaolin gives building maintenance teams the context their tickets are missing: whether the person who reported the problem says it is actually fixed. A Forge app for Atlassian Codegeist 2026 (Apps for Specialized Industries).

Residents report a repair in one sentence, in any language. Forge LLM triages the request by trade, urgency and location, then dispatches a technician. The technician has two buttons: **Fixed it** and **Need help**. **Only the resident can close the job.** Pressing "Fixed it" asks the resident, and "still broken" sends the job back out and counts another visit. The manager dashboard reports how many "fixed" jobs residents actually confirmed.

**Build with context:** Xiaolin gives every team in Jira Service Management the context their requests are missing: whether the person who asked says it's actually done.

Employees say what they need in one sentence, in any language: on the portal, by email, or to the Rovo agent. Xiaolin works out the team (IT, People/HR, Finance, Legal, Facilities), the kind of request and the urgency, then assigns it. Whoever handles it, a person or an AI agent, presses **Done**. **The request does not close until the person who asked confirms it.** "Not yet" sends it straight back.

## Examples (built into the app: Settings → Load example requests)
| Team | Someone says… | Closed only when… |
|---|---|---|
| IT | "VPN won't connect and I have a client call at 9 tomorrow" | the employee is connected |
| People / HR | "New starter joins on Monday and has no laptop or badge yet" | the hiring manager says everything is ready |
| People / HR | "My payslip is missing last month's overtime" | the employee says the pay is right |
| Finance | "Please reimburse my taxi receipts from the Melbourne trip" | the money arrives |
| Legal | "Can legal review this customer contract before Friday?" | the account owner has the redline |
| Facilities | "The screen in meeting room 3 won't turn on" | the person who booked the room says it works |

## Why
- Every service desk has the same gap: a request is closed when the *assignee* says it's done. Nobody asks the person who raised it.
- AI agents are now resolving service requests on their own. Someone still has to say "yes, that worked". **Agents shouldn't grade their own homework.**
- Facilities is one of the clearest cases. In England, the median social landlord has 76.0% of tenants satisfied with repairs and 73.0% satisfied with how long they take (Tenant Satisfaction Measures 2025/26). Repairs are the most common complaint category at the Housing Ombudsman (Annual Complaints Review 2024-25).

- Testing guide for judges: [docs/JUDGES.md](docs/JUDGES.md)
- MCP skill: [skill.md](skill.md)
- Lifecycle logic: `src/lib/flow.js` (pure, unit tested: `npm test`)
- Data is stored only in Forge KVS and Jira (Runs on Atlassian). All demo data is synthetic (Maple & Co. is a fictional company).
