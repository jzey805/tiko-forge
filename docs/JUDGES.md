# Xiaolin: testing guide for judges

**What it is:** employees say what they need in one sentence, in any language. Xiaolin works out the team (IT, People/HR, Finance, Legal, Facilities), the kind of request and the urgency, then assigns it. The assignee gets two buttons: **Done** and **Need help**. **The request does not close when the assignee taps Done.** Xiaolin asks the person who raised it first. "Yes" closes it. "Not yet" sends it straight back and counts the attempt.

**Needs:** an Atlassian Cloud site with **Jira Service Management** and **Rovo enabled**, and you as **site admin**. The Rovo agent and MCP tools need Rovo. Everything else (triage, buttons, portal confirmation, dashboard) works without it.
**Time:** about 12 minutes. All data is synthetic: *Maple & Co.* is a fictional company.

## 1. Install (1 min)
1. Open the installation link: [Install Xiaolin](https://developer.atlassian.com/console/install/8fa3341e-91e0-4a6c-a7b5-258f4bdf9db9?signature=AYABeOa3WKf34%2Fd5D%2FEoELEsqrwAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnc6y96KCh%2FpKOiffbwBpPwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNzh%2Fo%2Foc4%2FFRm39OwIBEIA7a59f4n1UZfE9c5fzBGLp2B1V8YQkjXJxzx2Ix9BG%2BhJ4EA4LJUgMTDTC96iIin4hOqt3jqmxnZvahYYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTiqsO%2FtN83Fwlbm69DC3mAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDn635yXv4iDW8dWrAgEQgDuTkWhYH3n8BRa5UdnMS5nz7xfTo6ycVeFGM7qVdcr4yiA32vTtPOh2hOBrXMSKuarHrj2VEhVt7s0mGQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAV7XuOBYDBxrP%2FgP4AmIIeAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy7A0Nt8US5vQ5%2FYGMCARCAO5iVApCR6WBCY3aZeietZ6Sb1nenOxJVHZD4FMMCv7K9iVx7ShhiafYGmnuRp%2FKz8YjiMFOUeBPsDIkHAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFNSXYki%2FvbOvSRwC9Z4QaH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIyGgTSiyZQ0tunsQT3VldB0xEvEY4S1lZFX2abCEj1lfP3jmPxJWaAMCWK9kHsPPqFzKnLjrb8Kp2z4%2BtEgNfm9sU%3D&product=jira)
2. Click **Get app**, choose your site, then click **Install**. If the dialog keeps spinning, refresh the page after about 20 seconds. The app is usually already installed; check **Jira → Apps → Xiaolin** in the left sidebar.

## 2. Create a service project (2 min, skip if you have one)
Jira → **Create space / project → Service management → General service management** (or Facilities). Any key works, for example `XL`. Xiaolin picks a request type that needs only a summary. The stock *Report a maintenance issue* form asks for 5 required fields; with Xiaolin, one sentence is enough. It closes requests through any workflow, including Facilities' multi-step case workflow.

## 3. Set up Xiaolin (2 min)
1. Jira top bar → **Apps → Xiaolin** → **Settings** tab.
2. **Service project:** pick the project from step 2.
3. **Who handles what:** click **Testing alone? Make me every assignee**. You become the assignee for every team and the service desk lead.
4. Set **Hours before reminding** to `0` so you can test reminders right away.
5. Click **Save settings**. Under **Load example requests**, click **All examples**, or load one team's pack.

You should see 16 synthetic requests from five teams (English and Chinese). Within a few seconds each one is routed. Open the **Requests** tab and click **Refresh**. The **Examples** tab shows what people can ask.

## 4. One request, one confirmation (3 min)
1. Open **"My payslip is missing last month's overtime"** and click the **Xiaolin** button under the title to expand the panel. It shows *People / HR · Pay & payslips*, the reason, the confidence and the assignee. The comment to the requester says "Got it — XL-… It's only closed when you say so."
2. Click **Done**. The stage becomes **Waiting for requester**, and a comment asks "Is it really sorted?". There is no close button for the assignee.
3. Open the same request in the **customer portal** (*Help center → Requests → My requests*; you created the samples, so you are the requester). The **Is it done?** panel shows progress and two buttons.
4. Click **No, not yet**, type "still missing 2 hours", then **Send it back**. In Jira the panel shows **Reopened by requester · Attempt 2**.
5. Click **Done** again, then **Yes, it's sorted** in the portal. The request closes through the project's workflow. Facilities' multi-step case workflow works too.
6. Or reply in words: on another request click **Done**, then comment in the portal "not yet, the money hasn't arrived" or "好了，谢谢".

## 5. An SOP: new starter (3 min)
1. Open **"New starter joins on Monday and has no laptop or badge yet"**. Xiaolin recognised the **New starter** procedure and split it into 5 steps: laptop and accounts (IT), badge and desk (Facilities), payroll (People).
2. In the panel, press **Done** on each step. Each team only acts on its own step.
3. In the portal, confirm each step with **✓ Yes, sorted**. Press **✗ Not yet** on *Building badge*. Only that step goes back to Facilities (attempt 2); the others stay confirmed.
4. Mark the badge done again and confirm it. When all 5 steps are confirmed, the request closes.

Also try: **"Jordan's last day is Friday"** (Leaver SOP) and **"Design team is moving desks to level 4 next week"** (Team move SOP).

## 6. Manager view and Rovo agent (2 min)
- **Apps → Xiaolin → Overview** shows "Teams marked N requests done. Requesters confirmed M." It also shows requests sent back, requests waiting for requesters, requests closed without confirmation, the done-first-time rate, and requests by team. **Nudge requesters now** sends reminders; after the set number, an unanswered request closes as "Closed, never confirmed", counted apart.
- **Examples** tab: what people can ask, team by team.
- **Rovo chat → Agents → Xiaolin** (needs Rovo). Try:
  - `My VPN won't connect and I have a client call at 9 tomorrow`. This raises and routes a new request.
  - `Which requests were marked done but not confirmed yet?`
  - `Send XL-3 back to the team, the requester says it's not sorted`

Safety line: **"Burning smell from a power socket near desk 14"** is triaged **emergency**. The reply only tells people to contact emergency services; Xiaolin never gives safety advice.

## 7. MCP tools (optional)
The app exposes `report-repair`, `list-repairs`, `get-repair` and `confirm-repair` through the Atlassian Rovo MCP server (`rovo:mcp` module). Any MCP client connected to your site (for example the chat tool employees already use) can raise and confirm requests, with JSM as the system of record. See `skill.md` in the repo.

## Removing it
Settings → Apps → Manage apps → Xiaolin → Uninstall. Delete the sample requests from the project if you want.

## Notes
- AI: triage uses **Forge LLMs** (Claude Haiku class), with keyword rules as a fallback. If the model is unavailable, or AI is switched off in Settings, triage still works and shows "keyword rules" as the source.
- Data stays on Atlassian: Forge KVS and Jira only. No external servers. *Runs on Atlassian.*
- Not for emergencies, and no medical or safety advice.
