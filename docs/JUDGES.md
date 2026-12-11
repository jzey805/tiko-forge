# Xiaolin: testing guide for judges

**What it is:** residents report a repair in one sentence. Xiaolin (Forge LLM + Rovo agent) works out the trade, urgency and location, then dispatches a technician. The technician gets two buttons: **Fixed it** and **Need help**. **The job does not close when the technician taps Fixed.** Xiaolin asks the resident first. "Yes" closes it. "Still broken" sends it straight back out and counts the visit.

**Needs:** an Atlassian Cloud site with **Jira Service Management** and **Rovo enabled**, and you as **site admin**. The Rovo agent and MCP tools need Rovo. Everything else (triage, buttons, portal confirmation, dashboard) works without it.
**Time:** about 10 minutes. All data is synthetic: *Maple Court* is a fictional building.

## 1. Install (1 min)
1. Open the installation link: `<INSTALL LINK>`
2. Choose your site and select **Jira**. Approve the permissions.

## 2. Create a service project (2 min, skip if you have one)
Jira → **Create space / project → Service management → Facilities**. Any key works, for example `XL`. Xiaolin picks a request type that needs only a summary. The stock *Report a maintenance issue* form asks residents for 5 required fields; Xiaolin needs one sentence. It closes requests through any workflow, including Facilities' multi-step case workflow.

## 3. Set up Xiaolin (2 min)
1. Jira top bar → **Apps → Xiaolin** → **Settings** tab.
2. **Service project:** pick the project from step 2.
3. **Who fixes what:** click **Testing alone? Make me every technician**. You become every trade's technician and the building manager.
4. Set **Hours before reminding** to `0` so you can test reminders right away.
5. Click **Save settings**, then **Create sample requests**.

You should see: 7 synthetic requests created (English and Chinese). Within a few seconds each one is triaged. Open the **Requests** tab and click **Refresh**.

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
