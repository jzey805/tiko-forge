# Xiaolin: resident-confirmed repairs for Jira Service Management

**Build with context:** Xiaolin gives building maintenance teams the context their tickets are missing: whether the person who reported the problem says it is actually fixed. A Forge app for Atlassian Codegeist 2026 (Apps for Specialized Industries).

Residents report a repair in one sentence, in any language. Forge LLM triages the request by trade, urgency and location, then dispatches a technician. The technician has two buttons: **Fixed it** and **Need help**. **Only the resident can close the job.** Pressing "Fixed it" asks the resident, and "still broken" sends the job back out and counts another visit. The manager dashboard reports how many "fixed" jobs residents actually confirmed.

## Why
- In England, the median social landlord has only **76.0%** of tenants who had a repair satisfied with the repairs service, and **73.0%** satisfied with the time it took (Tenant Satisfaction Measures 2025/26, GOV.UK). That leaves roughly one tenant in four unhappy with repairs.
- **Repairs (property condition) are the most common complaint category** at the Housing Ombudsman. In 2024-25 it investigated **43% more repair complaints** than the year before, and upheld 71% of all complaints it decided (Annual Complaints Review 2024-25).
- Yet in most service desks a repair ticket closes when the **technician** says it's done. Nobody asks the resident.

**Xiaolin's rule: agents shouldn't grade their own homework.**

- Testing guide for judges: [docs/JUDGES.md](docs/JUDGES.md)
- MCP skill: [skill.md](skill.md)
- Lifecycle logic: `src/lib/flow.js` (pure; unit tests in `test/`, run `npm test`)
- Data is stored only in Forge KVS and Jira (Runs on Atlassian). All demo data is synthetic.

## Develop
```
npm install
npx forge login        # Atlassian API token
npx forge register     # first time only: replaces app.id in manifest.yml
npx forge deploy
npx forge install      # choose your developer site, product Jira
```
