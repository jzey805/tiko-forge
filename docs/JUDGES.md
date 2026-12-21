# Tiko: testing guide for judges

**The point:** an AI agent can say it's done; only the person who asked can close it. With Tiko's validator on, Jira itself refuses to close a request Tiko tracks, whoever presses Done (a person, an automation rule, a bot or an AI agent), until the requester answers **Yes, it's sorted** in the portal. **Not yet** sends it straight back. Between asking and closing, each step goes to whoever's turn it is, so nobody has to chase.

**▶ Watch it first (2:42):** [youtu.be/Rm-QwrROOPA](https://youtu.be/Rm-QwrROOPA)

**If the requester never answers:** Tiko reminds them once a day, twice by default (both are in Settings), then closes the request itself as **Closed, not confirmed**, counted apart from confirmed ones. Nothing piles up.

**The 10-minute path, sections 1 to 6 in order:** 1 Install → 3 Set up (**include 3.6, the validator**) → **4** a bot tries to close a request and Jira refuses (1 min) → **5** the requester says "not yet", then "yes" (3 min) → **6** what the lead sees (2 min). Skip section 2 if you already have a service project (it adds 2 minutes). Sections 7–10 are optional extras and add about 15 minutes.

**Or follow it inside the app:** Apps → Tiko → **Overview** shows *Try Tiko in four steps*, with the buttons for steps 2 and 3, and ticks each step off as it really happens.

**What it does:** whoever says a request is done (the assignee pressing **Done**, an automation rule, a bot or an AI agent), **the request does not close.** Tiko asks the person who raised it first. "Yes" closes it. "Not yet" sends it straight back and counts the attempt. With the validator on, Jira itself refuses any other close. Getting the request to the right person on the way (routing by rules, step-by-step hand-offs) is there so nobody has to chase; it is not the point.

**Needs:** an Atlassian Cloud site with **Jira Service Management**, and you as **site admin**. Rovo is optional: only the Rovo agent, the contract check and the MCP tools (sections 6, 9, 10) need it. Everything else (triage, buttons, portal confirmation, dashboard) works without it.
**Time:** 10 minutes for the path above; about 25 for the whole guide. All data is synthetic: *Maple & Co.* is a fictional company.

**Before you start: if something is missing, this is what you see**

| You need | If it's missing |
|---|---|
| Jira Service Management, with a service project | Settings shows *No service projects found. Create one from the "Facilities" or "General service management" template first.* |
| A request type that needs only a summary and description (the General and Facilities templates have one) | **All examples** shows *No request type in this project accepts just a summary and description. Add a simple request type that asks only for a summary and description, then try again.* |
| The service project chosen in Settings | The Rovo agent answers *Tiko is not set up yet: an admin needs to choose the service project on the Tiko page.* |
| Permission to delete issues (only for **Remove example requests**) | *Could not delete: XL-… (you need permission to delete issues).* The rest are still deleted. |
| Rovo (only for sections 6, 9 and 10) | Everything else works. **Check with Tiko in Rovo** shows *Open Rovo and ask Tiko: "Check the contract on XL-… and translate it".* and the Tiko agent isn't listed in Rovo. |

We ran sections 1–6 word for word on a new site with no Rovo (15 Dec 2026): a new General service management space, 18 requests created and routed, **Let a bot try** refused by Jira, "not yet" sent it back as attempt 2, and "Yes, it's sorted" closed it. *Try Tiko in four steps* showed 4 of 4.

## 1. Install (1–2 min)
**Before you click:** the install dialog can keep spinning on *Installing…* even when the install worked. After about 20 seconds, check **Jira → Apps → Tiko** in the left sidebar before you try again.

1. Open the installation link: [Install Tiko](https://developer.atlassian.com/console/install/8fa3341e-91e0-4a6c-a7b5-258f4bdf9db9?signature=AYABeOa3WKf34%2Fd5D%2FEoELEsqrwAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnc6y96KCh%2FpKOiffbwBpPwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNzh%2Fo%2Foc4%2FFRm39OwIBEIA7a59f4n1UZfE9c5fzBGLp2B1V8YQkjXJxzx2Ix9BG%2BhJ4EA4LJUgMTDTC96iIin4hOqt3jqmxnZvahYYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTiqsO%2FtN83Fwlbm69DC3mAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDn635yXv4iDW8dWrAgEQgDuTkWhYH3n8BRa5UdnMS5nz7xfTo6ycVeFGM7qVdcr4yiA32vTtPOh2hOBrXMSKuarHrj2VEhVt7s0mGQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAV7XuOBYDBxrP%2FgP4AmIIeAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy7A0Nt8US5vQ5%2FYGMCARCAO5iVApCR6WBCY3aZeietZ6Sb1nenOxJVHZD4FMMCv7K9iVx7ShhiafYGmnuRp%2FKz8YjiMFOUeBPsDIkHAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFNSXYki%2FvbOvSRwC9Z4QaH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIyGgTSiyZQ0tunsQT3VldB0xEvEY4S1lZFX2abCEj1lfP3jmPxJWaAMCWK9kHsPPqFzKnLjrb8Kp2z4%2BtEgNfm9sU%3D&product=jira)
2. Click **Get app**, choose your site, then click **Install**. If the dialog keeps spinning, refresh the page after about 20 seconds. The app is usually already installed; check **Jira → Apps → Tiko** in the left sidebar. The same goes if it says *Installation failed*: check **Apps → Tiko** before you try again. Open the link by clicking it; a retyped or trimmed link fails.

## 2. Create a service project (2 min, skip if you have one)
Jira → **Create space** → **Service management** → **General service management** (or Facilities) → **Use template**. Choose **Company-managed**, give it a name, any key (for example `XL`) and any **Team type** (for example IT), then **Create**. On the *Welcome* screen that follows, click **Continue to space**. Tiko picks a request type that needs only a summary. The stock *Report a maintenance issue* form asks for 5 required fields; with Tiko, one sentence is enough. It closes requests through any workflow, including Facilities' multi-step case workflow.

## 3. Set up Tiko (2 min)
1. Jira left sidebar → **Apps → Tiko** → **Settings** tab.
2. **Service project:** pick the project from step 2.
3. **Who handles what:** click **Testing alone? Make me every assignee**. You become the assignee for every team and the service desk lead.
4. Set **Hours before reminding** to `0` so you can test reminders right away.
5. Click **Save settings**. Under **Load example requests**, click **All examples**, or load one team's pack.
6. **Recommended, 1 min, makes Jira itself refuse an early close** (safe on a test site: if you uninstall Tiko later, remove it first, see *Removing it* at the end): Space settings → **Request management → Workflows** → **Edit workflow** on the workflow the *Ask a question* request type uses (Tiko's examples are raised with it; in a General service management space that is *Simple ESM workflow for Jira Service Management*) → click the transition into **Done** (tick **Show transition labels**; in that workflow it is *Resolved*) → **Rules** → **Validate details** → **+** → pick **Only the requester closes it (Tiko)** → **Add** → **Update workflow**. If the **Add rule** dialog stops opening, reload the workflow page and try again. Section 4 shows what it does. **Testing alone?** You raised the example requests, so if you close one yourself, that is your own yes and it closes. To see Jira refuse, press **Let a bot try to close one** under the example buttons (section 4).

**You should see** (about 40–60 seconds to create, then a few seconds to route; click **Refresh** on the Requests tab):
- **18 requests**: IT 3 · People / HR 4 · Finance 3 · Legal 3 · Facilities 5
- **7 urgent, 1 emergency** (the burning smell), **3 step playbooks** (New starter 5 steps, Leaver 5 steps, Team move 3 steps)
- The two Chinese requests are routed to People / HR (annual leave) and Facilities (air conditioning), and their replies come back in Chinese.

Want to check these numbers before installing? `npm install && npm run demo` runs the same routing and lifecycle logic in memory and prints this table.

## 4. A bot tries to close a request: Jira refuses (1 min)
- **Quickest:** Tiko → **Overview** → *Try Tiko in four steps* → **Let a bot try**, or Tiko → **Settings** → *6. Load example requests* → **Let a bot try to close one**. Tiko's app account, labelled *A test bot*, tries to move *Kitchen tap on level 2 is leaking* to Done, the way an AI agent or an automation rule would. With the validator, Jira refuses and Tiko asks the requester at once; without it, the close goes through and Tiko moves it back. Open the request to see it, then answer in the portal as in section 5.
- **With the validator from step 3.6, by hand:** you raised the example requests yourself, so if you close one, that is your own yes and it goes through. To see what a real bot or AI agent meets, let an automation rule close one. Space settings → **Automation** → **Create flow** → trigger **Manual trigger from work item** → **Next** → **Action** → **Transition work item** to **Done** → **Enable**. Open **"Kitchen tap on level 2 is leaking"** and run the flow from the **Automation** menu on the right. Jira refuses the close; the **Audit log** on the Automation page shows *"Only the person who asked can close this request. Tiko will ask them whether it's sorted; it closes when they say yes."* A colleague's account gets the same refusal, and so does a call through the REST API. The refused close still counts as them saying "done": within five minutes Tiko moves the request to waiting, labels it `tiko-agent-closed` (an app account, as here) or `tiko-closed-early` (a person), and asks the requester. You don't need to wait: go on to section 5 and look at the kitchen tap again at the end. When the requester presses **Yes, it's sorted**, Tiko opens the way for that one close and shuts it again. Requests Tiko doesn't track are not affected.
- **Without the validator:** the close goes through, and Tiko moves it back to waiting within seconds, labels it `tiko-agent-closed` (an app account) or `tiko-closed-early` (a person), and asks the requester. The Overview counts a person's early close under *sent back* and an app account's under **Closed by AI agents and bots · confirmed · sent back**.

If the requester closes it themselves (without the validator), that counts as their confirmation.

## 5. The requester answers: "not yet", then "yes" (3 min)
1. Open **"My payslip is missing last month's overtime"** and open Tiko: the **Tiko** section in the right-hand sidebar (below *Automation*), or on some sites a **Tiko** button under the title. It shows *People / HR · Pay & payslips*, the reason, how it was routed and the assignee. The comment to the requester says "Got it — XL-… It's only closed when you say so."
2. Click **Done**. The stage becomes **Waiting for requester**, and a comment asks "Is it really sorted?". There is no close button for the assignee.
3. Open the same request in the **customer portal** (*Help center → Requests → My requests*; you created the samples, so you are the requester). Scroll to the bottom, under *Apps*: the **Is it done?** panel (the first load can take up to 20 seconds) shows progress, the request's reference, who did what and when, who has it now and for how long, and two buttons. The portal home (*Help center*) also shows a **Waiting for you** box with every request of yours someone says is done, answerable in place.
4. Click **No, not yet**, type "still missing 2 hours", then **Send it back**. In Jira the panel shows **Reopened by requester · Attempt 2**.
5. Click **Done** again, then **Yes, it's sorted** in the portal. The request closes through the project's workflow. Facilities' multi-step case workflow works too.
6. Or reply in words: on another request click **Done**, then comment in the portal "not yet, the money hasn't arrived" or "好了，谢谢".

## 6. What the lead sees, and the Rovo agent (2 min)
- **AI report card** (Apps → Tiko → Overview): one row for each AI agent, bot or rule that said "done". After section 4 there is a row for *A test bot (from Tiko settings)*: said done 1, no answers yet. Answer that request in the portal, press **Refresh**, and the row shows whether its "done" held up. Only answers from the person who asked count; silence is never a yes, and people are not graded.
- **Apps → Tiko → Overview** shows "Teams marked N requests done. Requesters confirmed M." It also shows requests sent back, requests waiting for requesters, requests closed without confirmation, the done-first-time rate, and requests by team. **Send reminders now** sends reminders without waiting; it never closes a request early. After the set number of reminders and one more full wait, an unanswered request closes as "Closed, never confirmed", counted apart. (With the wait at `0` from step 3.4, that happens on the third press.) Only a Jira admin or an admin of the service project sees these buttons, and everyone sees only the requests they can open in Jira.
- **Examples** tab: what people can ask, team by team.
- **Rovo chat → Agents → Tiko** (needs Rovo). Try:
  - `My VPN won't connect and I have a client call at 9 tomorrow`. This raises and routes a new request.
  - `Which requests were marked done but not confirmed yet?`
  - `Which urgent requests are still open, by team?`

Safety line: **"Burning smell from a power socket near desk 14"** is triaged **emergency**. The reply only tells people to contact emergency services; Tiko never gives safety advice.

## Optional extras (not needed to judge the close rule)
Tiko also helps a request reach done, so nobody has to chase. Each of these ends the same way: the request closes only when the person who asked says yes.

### 7. A playbook: new starter (3 min)
1. Open **"New starter joins on Monday and has no laptop or badge yet"**. Tiko recognised the **New starter** playbook and split it into 5 steps: laptop and accounts (IT), badge and desk (Facilities), payroll (People).
2. In the panel, press **Done** on each step. Each team only acts on its own step.
3. In the portal, confirm each step with **✓ Yes, sorted**. Press **✗ Not yet** on *Building badge*. Only that step goes back to Facilities (attempt 2); the others stay confirmed.
4. Mark the badge done again and confirm it. When all 5 steps are confirmed, the request closes.

Also try: **"Jordan's last day is Friday"** (Leaver playbook) and **"Design team is moving desks to level 4 next week"** (Team move playbook).

### 8. Your own process: a client campaign, handed from step to step (4 min)
1. **Settings → 5. Your own processes → Start from: Client campaign.** It fills in four steps in order (kick-off by the requester, three ideas, budget agreed, proposal by the requester) and a lead who signs it off (you, from step 3.3). Click **Save**.
2. In the **customer portal**, raise a request: *"Pitch for the Northwind spring campaign, client meeting on Thursday"*. Within about 20 seconds Tiko replies with the five steps, in order, and tells you it's your turn for the kick-off.
3. In the portal's **Is it done?** panel, press **I've done this**. The next step shows **in progress**; in Jira the request is assigned to its owner and an internal note says *@you Your turn: "Three ideas"*.
4. In Jira's Tiko panel press **Done** on each step as it becomes **their turn**. Steps that aren't their turn have no button. When it reaches the sign-off, press **Sign off**: the request closes.
5. **See a nudge without waiting a day.** Raise the same sentence again, press **I've done this** on its kick-off, and leave *Three ideas* open. On **Overview**, press **Demo: let a day pass**: Tiko moves the clock of every open step back 24 hours (each request's history says so) and runs the reminders. The person with *Three ideas* (you) is @mentioned in an internal note, and **Stuck now** shows the step. Press it again: the second nudge also @mentions the service desk lead. That is the last nudge for that step: Tiko stops there, and the step stays under **Stuck now**.
6. **Rush lane (optional, 1 min).** On a request still in progress, press **Make it a rush** in the Tiko panel. A red **Rush** tag appears, the person with the current step gets *"Rush … this request is now a rush"*, and the next hand-off starts with *"Rush — Your turn"*. With different people on different steps, the person after the current step is also told it's coming. Requests the rules mark urgent are in the rush lane from the start. A rush step is nudged after 4 hours (**Settings → Hours a rush step can wait**).
7. **Overview** shows **Passed on, nobody asked**: the hand-offs Tiko made.

### 9. Contract check and translation (needs Rovo, 3 min)
The checks a legal team runs on every contract are written down once: **Apps → Tiko → Settings → 4. Contract checks** (8 sensible defaults; edit them, one per line, and choose the translation languages).
1. Raise a request such as **"Please check the Desert Palm supply contract before Friday"** and attach [`docs/samples/supply-contract-ar.docx`](samples/supply-contract-ar.docx) (a short synthetic supply contract in Arabic). Tiko routes it to **Legal**.
2. In the request's **Tiko** panel press **Check with Tiko in Rovo**. Rovo chat opens with Tiko and the prompt filled in. Tiko reads the attachment, goes through every check, translates the contract, and asks you to approve saving it.
3. The panel shows **Contract check · N ok · N to look at · N missing** with the words each result relies on, plus **English** and **Chinese** translation buttons. In the sample, expect it to flag: the client's address is missing, **40,000 AED in clause 3 vs 45,000 AED in Appendix A**, no confidentiality clause, liability placed only on the client, and only the supplier can end it.
4. **Check looks right** records that the legal team agreed. That does not close anything: the request still closes only when the requester confirms.

### 10. MCP tools (optional)
The app exposes `raise-request`, `list-requests`, `get-request` and `confirm-request` through the Atlassian Rovo MCP server (`rovo:mcp` module). Any MCP client connected to your site (for example the chat tool employees already use) can raise and confirm requests, with JSM as the system of record. Tools only return requests the person using them can see in Jira. `skill.md` in the repo tells other agents how to work with the close rule, and never around it.

## What you should see at the end
After the 10-minute path, on the **Requests** tab (click **Refresh**):
- *Kitchen tap on level 2 is leaking*: **Waiting for requester**, labelled `tiko-agent-closed`. The Overview counts it under **Closed by AI agents and bots**. In the portal it shows who tried to close it and that Jira refused.
- *My payslip is missing last month's overtime*: **Confirmed by requester**, attempt 2.

On a site you have used before, the Overview totals also include your earlier requests. If you also mark the VPN request done and press **Send reminders now** three times without answering (with **Hours before reminding** at `0`, step 3.4), it becomes **Closed, never confirmed**. That is the gap Tiko makes visible: an assignee-only close would have counted it as done.

## Known limits, stated plainly
- Routing uses built-in keyword rules unless an admin turns on Forge LLM in Settings. On 100 requests the rules had never seen, 69 went to the right team, 16 to **General** for a person and 15 to the wrong team; requests in languages other than English and Chinese often land in General ([CLAIMS.md](CLAIMS.md)). Reassign in Jira, or turn on Forge LLM.
- Jira opens the **Tiko issue panel collapsed** each time, which we can't change. The right-hand **Tiko** card always shows the status, and the panel opens with one click.
- Playbook steps live inside the request as a checklist, not as Jira subtasks, so each team's work stays in one place for the requester. Steps run in order or all at once; steps that run side by side within an ordered process aren't supported yet.
- The shortest real wait before a step nudge is 1 hour. **Demo: let a day pass** shows it at once by moving open requests' clocks back; don't press it on a live service desk.
- If the project's workflow needs extra required fields to close, Tiko marks the request confirmed but leaves the status for an agent to move.
- Requests raised through the Rovo agent take 15–40 seconds, most of it Rovo itself.
- Contract checks read **.docx** and **.txt** attachments, or the request text. PDFs and scans are not read yet: attach a .docx or paste the text. Very long contracts are cut at 24,000 characters.
- A contract check is a first pass so the legal team doesn't start from zero. It is **not legal advice**; the legal team decides.
- Rovo starts a contract check when someone presses the button or asks Tiko in chat; it doesn't run by itself when the request arrives.
- An admin adds the validator to each workflow by hand (step 3.6). Tiko doesn't edit workflows itself, so it doesn't ask for workflow admin permission.
- **Before uninstalling Tiko, remove the validator** (about 30 seconds, see *Removing it*). Jira treats a validator from an uninstalled app as failed, so the Done transition would be blocked for everyone.
- The gate covers requests Tiko tracks: those raised after it was installed, in the project it follows. Requests already open before the install close as they did before.
- Tiko follows **one service project** per site. A managed service team with a project per customer would need one project for now.
- The portal shows the requester each step's name and who has it. That suits an internal service desk; for outside customers there is no option yet to hide internal steps and names.
- There is no one-click override for the team when a requester keeps saying "not yet". Each "not yet" is recorded with its reason; for work where the team should decide, use a process signed off by a lead.
- Not for emergencies. Tiko never gives medical or safety advice.

## Permissions and what Tiko changes on your site
| Scope | Why |
|---|---|
| read:jira-work, write:jira-work | Read requests; assign, label, comment and transition them; delete example requests on **Remove example requests** |
| read:jira-user | Show assignee names |
| read:servicedesk-request, write:servicedesk-request | Raise example and Rovo requests; post customer-visible and internal comments |
| storage:app | Keep each request's routing, playbook steps and history in Forge storage |

Tiko creates **no projects, fields or workflows**. It sets no issue properties: whether a request may close is kept in Tiko's own storage, which its workflow validator (a Forge function) reads, so no person, rule, bot or AI agent with edit rights can open it. It adds labels (`tiko`, `tiko-<team>`, `tiko-<urgency>`, `tiko-sop-…`, `tiko-reopened`, `tiko-confirmed`, `tiko-agent-closed`, `tiko-closed-early`, `tiko-contract-checked`) and comments signed "— Tiko". **Remove example requests** deletes only the example requests it created; **Clear tracked requests** makes it forget its records. Uninstalling removes its storage.

## AI and cost
No external servers and no egress: data never leaves your Atlassian site. The Rovo agent, including contract checks and translations, runs on your site's own Rovo and its Rovo allowance. Forge LLM (billed to the app developer) is **off by default** and not needed for any step in this guide.

## Removing it
If you added the validator in step 3.6, remove it from the workflow first. Then Settings → Apps → Manage apps → Tiko → Uninstall. Delete the sample requests from the project if you want.
