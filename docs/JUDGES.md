# Xiaolin: testing guide for judges

**What it is:** employees say what they need in one sentence, in any language. Xiaolin works out the team (IT, People/HR, Finance, Legal, Facilities), the kind of request and the urgency, then assigns it. The assignee gets two buttons: **Done** and **Need help**. **The request does not close when the assignee taps Done.** Xiaolin asks the person who raised it first. "Yes" closes it. "Not yet" sends it straight back and counts the attempt.

**Needs:** an Atlassian Cloud site with **Jira Service Management** and **Rovo enabled**, and you as **site admin**. The Rovo agent and MCP tools need Rovo. Everything else (triage, buttons, portal confirmation, dashboard) works without it.
**Time:** about 10 minutes. All data is synthetic: *Maple & Co.* is a fictional company.

## 1. Install (1 min)
1. Open the installation link: [Install Xiaolin](https://developer.atlassian.com/console/install/8fa3341e-91e0-4a6c-a7b5-258f4bdf9db9?signature=AYABeOa3WKf34%2Fd5D%2FEoELEsqrwAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnc6y96KCh%2FpKOiffbwBpPwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNzh%2Fo%2Foc4%2FFRm39OwIBEIA7a59f4n1UZfE9c5fzBGLp2B1V8YQkjXJxzx2Ix9BG%2BhJ4EA4LJUgMTDTC96iIin4hOqt3jqmxnZvahYYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTiqsO%2FtN83Fwlbm69DC3mAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDn635yXv4iDW8dWrAgEQgDuTkWhYH3n8BRa5UdnMS5nz7xfTo6ycVeFGM7qVdcr4yiA32vTtPOh2hOBrXMSKuarHrj2VEhVt7s0mGQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAV7XuOBYDBxrP%2FgP4AmIIeAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy7A0Nt8US5vQ5%2FYGMCARCAO5iVApCR6WBCY3aZeietZ6Sb1nenOxJVHZD4FMMCv7K9iVx7ShhiafYGmnuRp%2FKz8YjiMFOUeBPsDIkHAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFNSXYki%2FvbOvSRwC9Z4QaH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIyGgTSiyZQ0tunsQT3VldB0xEvEY4S1lZFX2abCEj1lfP3jmPxJWaAMCWK9kHsPPqFzKnLjrb8Kp2z4%2BtEgNfm9sU%3D&product=jira)
2. Click **Get app**, choose your site, then click **Install**. If the dialog keeps spinning, refresh the page after about 20 seconds. The app is usually already installed; check **Jira → Apps → Xiaolin** in the left sidebar.

## 2. Create a service project (2 min, skip if you have one)
Jira → **Create space / project → Service management → Facilities**. Any key works, for example `XL`. Xiaolin picks a request type that needs only a summary. The stock *Report a maintenance issue* form asks residents for 5 required fields; Xiaolin needs one sentence. It closes requests through any workflow, including Facilities' multi-step case workflow.

## 3. Set up Xiaolin (2 min)
1. Jira top bar → **Apps → Xiaolin** → **Settings** tab.
2. **Service project:** pick the project from step 2.
3. **Who handles what:** click **Testing alone? Make me every assignee**. You become the assignee for every team and the service desk lead.
4. Set **Hours before reminding** to `0` so you can test reminders right away.
5. Click **Save settings**. Under **Load example requests**, click **All examples**, or load one team's pack.

You should see 16 synthetic requests from five teams (English and Chinese). Within a few seconds each one is routed. Open the **Requests** tab and click **Refresh**. The **Examples** tab shows what people can ask.

## 4. The core loop (4 min)
1. Open the request **"The light in my bathroom is out"** and click the **Xiaolin** button under the title to expand the panel. It shows: *Electrical · routine · Flat 4B*, the reason, confidence, and the assigned technician. The customer-facing comment says "Noted — your request is XL-1 … It's only done when you say so."
2. Click **Fixed it**. The stage becomes **Waiting for the resident**, and a comment asks the resident "Is it really working now?". There is no button for the technician to close it.
3. Open the same request in the **customer portal** (*Raise a request → Requests → My requests*; you created the samples, so you are the resident). The **Is it fixed?** panel shows progress and two buttons.
4. Click **No, still broken**, type "worked for an hour, now dark again", then **Send it back**. Back in Jira the panel says **Reopened by resident · Visit 2**, and the issue has moved back to an in-progress status.
5. Click **Fixed it** again. In the portal, click **Yes, it's fixed**. The issue is resolved and the stage is **Verified by resident**.
6. Try replying in words instead: on another request, click **Fixed it**, then add a comment in the portal such as `still dripping` or `好了，谢谢`. Xiaolin reads the reply and reopens or closes the request.

Also check:
- **"Smell of gas near the boiler cupboard"** is triaged **emergency**. The resident's reply tells them to call their local emergency number. Xiaolin never gives safety instructions.
- **"3号楼电梯又停了"** (Chinese) is triaged *Lift · urgent*, and the resident's replies come back in Chinese.
- **"When is bin collection day?"** is not a repair, so it goes to the manager.

## 5. Manager view (1 min)
**Apps → Xiaolin → Overview** shows "Technicians marked N jobs fixed. Residents confirmed M." It also shows reopened jobs, jobs waiting for residents, jobs closed without confirmation, first-time-fix rate, and requests by trade.
Click **Nudge residents now** to send reminders. After the set number of reminders, an unanswered job closes as **"Closed, never confirmed"**. That number is kept apart from verified fixes.

## 6. Rovo agent (2 min, needs Rovo)
Open **Rovo chat → Agents → Xiaolin** and try:
- `My kitchen tap has been dripping all night, flat 12`. This files and triages a new request.
- `Which repairs did technicians mark fixed but residents haven't confirmed?`
- `Send XL-2 back out, the resident phoned and it's still broken`

## 7. MCP tools (optional)
The app exposes `report-repair`, `list-repairs`, `get-repair` and `confirm-repair` through the Atlassian Rovo MCP server (`rovo:mcp` module). Any MCP client connected to your site (for example a chat bot residents already use) can file and confirm repairs, with JSM as the system of record. See `skill.md` in the repo.

## Removing it
Settings → Apps → Manage apps → Xiaolin → Uninstall. Delete the sample requests from the project if you want.

## Notes
- AI: triage uses **Forge LLMs** (Claude Haiku class), with keyword rules as a fallback. If the model is unavailable, or AI is switched off in Settings, triage still works and shows "keyword rules" as the source.
- Data stays on Atlassian: Forge KVS and Jira only. No external servers. *Runs on Atlassian.*
- Not for emergencies, and no medical or safety advice.
