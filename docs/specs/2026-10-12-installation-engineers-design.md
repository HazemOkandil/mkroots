# Roots Installation Engineers department: clinics and devices, warranties, service jobs from the doctor's call to a signed visit, and the two project site visits

Spec v3 · 13 October 2026 · Owner: MK Roots (CEO) · Status: **awaiting owner approval**

Version 1 was written on 12 October 2026. Version 2 answered the first review and version 3 the final pass, both on
13 October; the **Review logs** at the end list every finding and what was done about it.

This spec builds on four earlier specs:

- the Stage 1 spec (`2026-10-06-redesign-and-fixes-design.md`), called **the Stage 1 spec**;
- the 1.2 acceptance changes (`2026-10-10-acceptance-changes-1.2.md`, rulings C1–C12), called **the 1.2 changes**;
- the Stage 2–3 spec (`2026-10-07-stage-2-cloud-and-stage-3-two-step-design.md`), called **the Stage 2–3 spec**;
- the Site Engineers spec (`2026-10-07-site-engineers-design.md`, release 1.3), called **the Site spec**.

Its build starts on the released cloud-ready build (1.4) and takes in two-step sign-in (1.5) as soon as that is
released. It is installed on the cloud server **after the move and after two-step sign-in**, as **1.6 "Installation"**
(section 12.1). This leaves the Site spec's version chain unchanged. You can choose otherwise (Q8).

**How to read this.**
- **For you, in plain words:** sections 1–3 and 5–10, and 13. They describe what people see and do, with no code.
- **For whoever builds it (the builder):** section 4 (data and routes), 11 (what is reused), 12 (build plan) and
  **14 (implementation notes)**. Section 14 holds the technical detail behind sections 3 and 5–10, numbered to match:
  14.6 holds the detail for section 6, and so on. Sections 4, 11 and 12 each open with a short plain summary.
- Words with a special meaning are explained in 1.5.
- In the examples, **you** are the CEO, **Mohamed** is the coordinator, **Rania** works at Reception, and **Tarek** and
  **Youssef** are Installation engineers. Roots shows everyone's real names. Rania appears only where Reception has the
  Service calls tool, which waits for your answer to Q12.

---

## 1. In plain words

### 1.1 What the Installation department will do

- Roots keeps **one list of every clinic** MK Roots has equipped: new fit-outs and old clinics alike.
- For each clinic, Roots keeps **every device**: what it is, brand, model, serial number and room. It also keeps when the
  device was delivered and installed, and by whom. For a new fit-out it also keeps when delivery and installation are
  **expected**, so each device's timeline shows the plan and what really happened.
- Each device has its **warranties**: the manufacturer's (honoured by the local agent) and MK Roots' own, if MK Roots
  gives one (Q4). Each warranty has a start date and an end date.
- Each device has a **service interval** and a **next service date**.
- Each device has a **history**: everything that ever happened to it, with dates.
- Every piece of work is a **job**: a repair, a routine service, an installation, a warranty check or a site visit.
- Every job follows the same five steps, shown at the top of the job: **Call · Check · Approval · Visit · Signed**.
- Roots warns everyone **30 days before a warranty ends**. When devices are **due for service**, it reminds the engineers
  and the coordinator, and one tap turns the reminder into a service job.
- When a new fit-out project starts, the engineers are asked to **list its devices** from the quotation. When the
  devices are due to be installed, **Plan installation** turns them into an installation job, and Roots warns when an
  expected delivery or install date passes.
- Roots creates the **two site visits** on every fit-out project by itself, when the two stages you name reach 100%.
  Visit 1 checks the site's device points; visit 2 checks them again or installs and hands over the devices, as you
  choose (Q1).
- Your **old devices** come in from your spreadsheets. Roots checks every row and saves nothing until you or the
  coordinator say so.

### 1.2 A day in the life

In this example, **you** are the CEO and **Mohamed** is the coordinator.

**Tuesday 09:10.** Dr Hany of Capital Dental rings the office, and Mohamed takes the call. "Chair 2 isn't spraying
water, and the autoclave shows E-23. Please also check the noise from the suction."

**09:11.** Mohamed opens **New service call** and types "Capital". He picks the clinic and ticks Chair 2 and the
autoclave. He types the doctor's words and adds the suction as a second request, marks it "Partly working" and sends
it. It becomes **J-87**. Every Installation engineer gets a red alert. (If you say yes to Q12, Rania at Reception can
send calls like this too, and Mohamed then gets a normal note.)

**09:20.** Tarek taps the alert and then **I'll take this**. The other engineers' alerts disappear. He reads the device
cards:
- The chair is under the agent's warranty until 03/2027 and is marked "Agent only".
- The autoclave's warranty ended in 2025. It was last serviced in November 2025 and is fed with tap water.

**09:40.** Tarek writes his **plan**: what he found, the fix and the visit (Thursday 10:00–12:00, with Youssef). He lists
the tools, a door seal from stock, an RO cartridge to order and a copy of the warranty card to take. He adds the
expected outcome and who pays. He also answers each of the doctor's requests:
- Water spray: "Can't do — agent's warranty, I booked the agent."
- Suction noise: "Will do."

He taps **Send plan for approval**. You and Mohamed both get a red alert.

**10:42.** You open the red alert that came at 09:40. You read the plan on one screen and tap **Approve**. Mohamed's
alert for the plan disappears, and he gets "Book the visit: J-87" with Thursday 10:00, Tarek and Youssef already filled
in. One tap books it. Tarek and Youssef get "Visit booked for you", and Mohamed calls the doctor back to confirm
Thursday 10:00.

**Thursday 10:05.** At the clinic, Tarek (who is booked) taps **Start visit** and takes "before" photos with the camera.
He does the work. Dr Hany also asks him to look at the operating light, so Tarek adds it to the report as a new request.
In the report he writes:
- what he did on each device;
- the parts used, each marked "in the approved plan" or not;
- a result for **every** one of the doctor's requests, including the light: Done, Partly, Not done or Later;
- the autoclave's next service date (Roots fills in 12 months from today).

He also takes "after" photos. All of this works with no signal.

**11:50.** Tarek hands the phone to Dr Hany. Dr Hany reads a short summary and one sentence in English and Arabic. He
types his name in Arabic, sees it drawn in handwriting, and taps **Sign**. The job reads **Done — signed by Dr Hany
(doctor)**. Mohamed is told, and you see it on the board. The autoclave's history now shows the service, the
new door seal and the next service date.

**Some weeks later, 07:00.** Roots warns the engineers, Mohamed and you: "Warranties ending within 30 days at Nile
Dental Center: Planmeca OPG (ends 11/11/2026)." Youssef taps **Book a check before it ends**. This is a warranty-check
job that goes through the same five steps, so any fault is found while the device is still covered.

**And on the fit-out side:** when the Nile Dental Center project was created, the engineers got "List the devices for
Nile Dental Center". Karim (Site lead) ticked the quotation **Shared with Installation**, and Youssef added the 14
planned devices with their expected delivery and install dates. Weeks later, Karim moves "MEP rough-in" to 100%. Roots
creates **Site visit 1 — Nile Dental Center** for Installation by itself, with a checklist built from those 14 devices
and "Visit by" set 3 working days ahead, so the points are checked before the partitions close the walls.

### 1.3 What you and the coordinator will see and approve

- **You and the coordinator approve plans.** Whoever of you acts first decides. The other person's red alert disappears.
  If they open the plan anyway, they read "Already approved by … at 10:42". Nobody approves a plan they wrote.
- **The coordinator books every visit**: who goes, which day, what time. When you approve, the coordinator is asked to
  book, with the plan's suggestion already filled in. When the coordinator approves, they can book in the same step.
- **The coordinator also**:
  - answers the engineers' questions;
  - decides unusual cases: a visit that could not happen, a missing signature, a report that arrived late or from
    someone who was not booked;
  - closes, with a reason, a job whose doctor never signs (**Closed — not signed**; you are told, Q13);
  - runs the spreadsheet import (you can too);
  - enters in Setup the two stages you name for the site visits.
- **Settings.** You and the coordinator can both change Installation's settings. Whenever one of you changes one, the
  other is told, with the old and the new value.
- **Both of you** see the **Installation board**, which lists:
  - plans to approve and visits to book;
  - warranty alerts, site visits due, and site visit 1 jobs past their "Visit by" date;
  - devices whose expected delivery or install date has passed;
  - visits waiting for the doctor's sign-off, jobs closed without it, sign-offs worth a second look, and devices left
    switched off;
  - anything that changed one of your rules: a project's site visits switched off, parts used outside an approved plan,
    warranty details edited.

  Each line opens a side panel, so you work through the list without leaving it. The board's top line shows the main
  numbers (open jobs, waiting for approval, visits this week, warranties ending, service due, site visits due). The
  same numbers appear as a tile on the Overview, **if the Overview is switched on for you in Setup**; it is off for the
  CEO unless you switch it on, so the board is where you always find them.
- **Nothing is ever deleted**, with two exceptions, both for photo files only:
  - a visit photo the coordinator removes with a reason (for example, a patient in the picture);
  - a photo file that was never attached to anything after 30 days (for example, its report was discarded on the
    phone), which the nightly cleanup removes.

  In both cases the record that the photo existed stays, with who or what removed it and why. A wrong device, clinic or
  import is **voided** with a reason: it leaves the lists and stays in the history.

### 1.4 What "done" means

Installation 1.6 is done when:

1. **Clinics and devices.** Every clinic and device can be added by hand (phone or laptop) or from a spreadsheet, with
   warranties, service dates and a dated history. New fit-out devices carry their expected delivery and install dates,
   become installation jobs with **Plan installation**, and are flagged when an expected date passes. The spreadsheet
   import shows a full check before anything is saved, and an import can be undone.
2. **Calls become jobs.** A doctor's call becomes a job in under a minute, with the doctor's own words. Any engineer can
   take it, check the devices and the project's details shared with Installation, and send a plan with the tools,
   parts, papers, timeline and expected outcome.
3. **Approval.** You or the coordinator approve from a phone in two taps, and exactly one decision counts. The
   coordinator books the visit.
4. **Visits.** A booked engineer records the visit on the phone, with or without signal: the work done, parts, before and
   after photos, a result for each of the doctor's requests, the next service dates, and the doctor's typed-name
   signature. A job is **Done** only when **every** visit of the job was signed by the doctor (or by a stand-in you
   allow, Q6), when the coordinator recorded the doctor's confirmation by phone and you allow that (Q6), or when you or
   the coordinator approved a "Solved by phone" plan. A job whose doctor never signs is closed with a reason as
   **Closed — not signed** (Q13); it never shows as Done.
5. **Warranties and service.**
   - Warranty alerts arrive 30 days ahead, once per clinic, to the engineers, the coordinator and you.
   - Service-due reminders arrive once per clinic, with one tap to make a service job.
   - The **Warranties & service** page lists what ends or is due, by clinic or by project.
6. **Site visits.** The two site visits are created exactly once per project, and only after the chosen stages reach
   100%. Nothing happens while the stages are "Not chosen yet". A check visit records the checklist and no device
   results; an install visit records each device installed and the hand-over.
7. **Who sees what.**
   - Reception, if you switch the Service calls tool on for it (Q12), sees only the calls its department sent, a short
     clinic lookup while sending a call, and the ordinary Roots requests sent to it (such as part orders, which it
     receives either way).
   - Site sees the visit tag on its own projects' stages, and the points to fix as ordinary Roots requests.
   - Installation sees a summary of fit-out projects and the project papers shared with it (Q10).
   - Nobody else sees Installation's records.

   Every rule is checked on the server and tested.
8. **Testing and acceptance.** The real-phone tests pass with nothing lost and nothing sent twice. The rollback test
   passes, and you have accepted it on your test copy, where the morning warranty and service checks run exactly as they
   will on the live system.

### 1.5 Words we use

| Word | Meaning |
|---|---|
| **You** | The CEO (the "ceo" role in Roots): the owner reading this spec |
| **Coordinator** | The person with the "admin" role in Roots (Mohamed in the examples). Takes calls, books visits, runs Setup |
| **Oversight** | You and the coordinator together. "Oversight can" means either of you can |
| **Engineer** | An active person in the Installation Engineers department. There is **no Installation lead**: every engineer has the same rights |
| **Reception** | People in Admin & Reception (any department with the new "Service calls" tool). The tool stays off for every department until you answer Q12 |
| **Clinic** | A doctor's practice that MK Roots equipped or looks after, e.g. **C-12**. It may or may not have a Roots project. One clinic can have several projects (the fit-out, a later expansion) |
| **Device** | One machine with its own serial number, e.g. **D-1043**. Smaller items, such as a handpiece or a scanner's PC, can sit under their chair or CBCT as sub-devices |
| **Warranty** | One promise to repair or replace. It can be the **manufacturer's** warranty (honoured by the local agent), **MK Roots'** own workmanship warranty, a **service contract**, an **extension**, or the short warranty on a **replaced part**. A device can have several |
| **Basis** | The date a warranty counts from: the install date, handover date, invoice date, delivery date or activation date, or a date typed from the certificate |
| **Agent only** | The manufacturer says only its agent may open the device while it is under warranty. If MK Roots opens it, the warranty may be lost |
| **Service due** | The date a device needs routine maintenance: its last service plus its interval |
| **Job** | One piece of work for Installation, e.g. **J-87**: a repair, a service, an installation, a warranty check or a site visit. We say "job", not "request", so it is never confused with the Requests tab between departments |
| **The doctor's requests** | What the doctor asked for, in their own words, one line each. Every one is answered in the plan and gets a result at the visit |
| **Plan** | The engineer's request for your approval: what was found, the fix, the visit date and time, who goes, tools, parts, papers, the expected outcome and who pays |
| **Visit** | One trip to the clinic. A job can need more than one |
| **Sign-off** | The doctor's typed name on the engineer's phone at the end of a visit. It is drawn in handwriting with a stamp line, the same way Roots signatures work. It records what the engineer says the doctor confirmed; it is not proof of identity (2.2). Every visit has its own sign-off |
| **Waiting for sign-off** | A job whose work is finished but where at least one visit has no doctor's signature yet. It is not Done |
| **Closed — not signed** | A job the coordinator or you closed, with a reason, because the doctor never signed (refused, could not be reached, or disputes the work). It is final, and it is never counted as Done |
| **Site visit** | One of the two fixed visits on every fit-out project, after the two stages you name. A **check** visit checks the site's device points; an **install** visit installs the devices and hands them over (Q1) |
| **Plan installation** | The button that turns a project's planned or delivered devices into an installation job |
| **Stage** | One step of a project's work, such as "MEP rough-in" (called "levels" before 1.3) |
| **Summary view** | The short, read-only view of a record that another department may see, for example Reception's view of a job or Installation's view of a Site project. It shows only the fields listed in 3.3 |
| **Shared with Installation** | A tick on a project paper (for example the quotation) that lets Installation open that one paper |
| **Board** | The Installation board (5.16): your and the coordinator's list of everything that needs one of you |
| **Tag** | A small read-only label on a project's stage, showing the Installation visit's status. Site sees it on its Stages tab |
| **Void** | Marking a wrong record as wrong, with a reason. It is hidden from lists and kept in the history. Nothing is deleted |
| **Waiting to send** | Work saved on the phone that has not reached Roots yet |
| **Working day** | Saturday to Thursday by default, as set in Site's settings (Site spec). Installation uses the same days |
| **Quiet hours** | 20:00 to 08:00 by default (Setup). Timed reminders that fall due then, or on a day that is not a working day, wait for the next working morning (7.6) |

---

## 2. Decisions

### 2.1 Your decisions (binding)

From your brief (I1–I8) and your answers to the follow-up questions (I9–I17):

| # | Topic | Decision | Section |
|---|---|---|---|
| I1 | Full details of every installation | Every project's installations: each device's full details, install date, the services done, and a timeline for each device (what was planned and what happened) | 4.3, 5.11–5.13, 6.12 |
| I2 | Warranty dates | Each device's warranty start date and end date | 7.1 |
| I3 | Where requests come from | Service and installation requests reach Installation "from the coordinator or the admin" (your words), who forward them after taking the call. In Roots, "admin" is the coordinator's own role, and "we will forward" sounds like you and the coordinator, so this spec reads it as **you and the coordinator** until you answer Q12. If you also mean the Admin & Reception staff, their new **Service calls** tool is switched on in Setup: they type the call, follow the calls their department sent, and answer the engineers' questions. You still approve every plan | 6.2, Q12 |
| I4 | The doctor's requests | The doctor's own requests are part of the request and stay with it to the end | 6.2, 6.7, 6.8 |
| I5 | Engineers verify | Engineers verify each request "by checking the device details and everything on the project details" (your words) | 6.3, Q10 |
| I6 | The request to approve | Engineers send the CEO and the coordinator a request to approve. It lists the tools, papers and parts they need, the timeline for the visit and the fix, and the expected outcome | 6.4 |
| I7 | Project site visits | Installation visits each project's site twice, after two stages of the work, and records those visits in Roots | 6.11 |
| I8 | All devices in Roots | All installation data for old and new devices is in Roots, so the engineers can do all of the above | 6.12, 8 |
| I9 | Who approves | Either the CEO or the coordinator approves, whoever sees it first | 6.5 |
| I10 | The two stages | Two fixed stages, the same in every project. You will name them later | 6.11, Q1 |
| I11 | Warranty alert | 30 days before a warranty ends, to the Installation engineers, the coordinator and the CEO | 7.3 |
| I12 | Service reminders | Periodic "service due" reminders for devices that have a service interval | 7.4, Q9 |
| I13 | Warranty list | A page of warranties ending soon, by project or by clinic | 5.14, 7.5 |
| I14 | Old devices | Both an Excel import and manual entry | 8 |
| I15 | The team | Installation engineers only, with no lead. The coordinator assigns visits. Every engineer can check and send requests | 3 |
| I16 | A finished visit | Records the work done and parts used, before and after photos, the doctor's sign-off (typed name, like Roots signatures) on the engineer's phone, and the next service date. This spec applies it to **every** visit of a job, not only the last | 6.7, 6.8 |
| I17 | Name and email | The app is called Roots. Accounts use @mk-roots.com addresses | 3.5 |

### 2.2 Choices the builder made for you (you may overrule any of them)

| Topic | Choice | Why |
|---|---|---|
| Version and timing | This is release **1.6 "Installation"**, installed on the cloud server after the move **and after two-step sign-in (1.5)**, once 1.5 has run 5 working days. The Site spec's version chain is unchanged. The build starts as soon as 1.4 is released and takes roughly 4–6 weeks to build and test, so it would not be ready much before two-step anyway. Q8 explains the other placements and their cost | Engineers work inside clinics, so they need Roots outside the office Wi-Fi. Two-step sign-in is in place before doctors' names and phones, their typed signatures and clinic photos reach the internet-facing server. Neither the cloud move nor two-step waits for Installation |
| One word | A piece of Installation work is a **job** | The Requests tab between departments already uses "request" |
| Booking after your approval | When you approve, the job waits as **Approved — to book**, and the coordinator is asked to book it with the plan's suggestion filled in. When the coordinator approves, they book in the same step. You *can* book when the coordinator is away; this is recorded and the coordinator is told (a normal note, 9.2), but you are never asked to book, except as a stand-in on a "Clinic stopped" job (next rows) | You said the coordinator assigns visits |
| Nobody approves their own plan | If the coordinator wrote the plan, you approve it, and the other way round | The same rule as "you cannot verify your own work" today |
| Who may do a visit | Only the engineers the coordinator booked start a visit and send its report. They may bring a helper, who is recorded as "went". If someone who was not booked sends a report (for example from a phone that was offline when the visit was re-assigned), it is kept and goes to the coordinator to accept | You said the coordinator assigns visits. The coordinator can add a person to a visit in one tap |
| Site visits need approval | Yes, one tap, like every other visit (Q3). If you or the coordinator switch this off in Setup, only **site visits** skip approval: their plan is recorded as "No approval needed (Setup)" and goes straight to booking. Repairs, services, installs and checks always need approval. Switching it off or on tells the other of you | One simple rule: nobody travels without approval |
| When a site visit is created | When the chosen stage reaches **100%**, never before (Q14 asks whether visit 1 should be planned from 80% instead). From 80%, the project appears in a **Coming up** list, without any alert | You said "after" the stage. The list lets the coordinator plan ahead |
| Site visit 1 before the walls close | Site visit 1 gets a **Visit by** date: 3 working days after its stage reached 100% (Setup). It shows on the job and the approval card, and in red on the board once it has passed. While visit 1 is not done, Site sees "Installation visit 1 not done yet" on its later stages and is asked "Save anyway?" when it moves one of them above 0%. It is a warning, never a hold (Q14) | Visit 1 must check the device points before partitions close them, and Site's work must never be stopped by a rule you did not set |
| Changing the two visits for one project | You said the two stages are the same in every project. So the coordinator may pick a different stage for one project **only** when Roots shows "No stage matched" for it. Switching the visits off for one project needs a reason, **tells you**, and stays on the board. Marking a visit "Not needed" works the same way | A visit you said happens on every project is never removed quietly. Q1 asks whether visits may ever be skipped |
| Nothing retroactive | Projects that finished a chosen stage before visits were switched on are listed for the coordinator to decide. Roots does not create a burst of jobs | Avoids dozens of jobs on the first day |
| What Installation sees of a Site project | A **summary view** of every live fit-out project, from the day it is created: name, doctor, phase and stages with progress and dates, plus the papers ticked **Shared with Installation**. Never the details text, team, problems, submissions, money or other papers, until you answer Q10 | Engineers must list the devices and plan the two visits. Your rule C11 keeps departments apart, so this widening is yours to approve |
| Listing a new fit-out's devices | When a fit-out project is created, the engineers get a normal "List the devices for Nile Dental Center". Any engineer adds the planned devices from the shared quotation, with expected delivery and install dates. The board counts fit-outs with no devices listed, and warns when site visit 1's stage is "Coming up" while no devices are listed | Site visit 1's checklist is built from these devices |
| Installing a fit-out's devices | Two ways, never both for the same device: site visit 2 when Setup says it installs (Q1), or **Plan installation**, which turns ticked planned or delivered devices of a project into an installation job (for example a CBCT that arrives after handover). That job needs no doctor's words, because it comes from the project, not a call; the doctor's requests can still be added. When a device's expected delivery or install date passes and it is not installed or on an installation job, the board lists it under **Expected dates passed**, and the engineers and the coordinator get one normal note per project that morning | You said Installation receives installation requests too; planned dates must not pass unnoticed |
| Installation's own projects | From 1.6, every piece of work on devices at a clinic (installing, servicing, repairing, checking) is a **job**, so it always gets a plan, approval, a visit and the doctor's sign-off. Installation's own projects (Stages, Papers, Submissions) carry on for work that is not about devices at a clinic, and for projects open at go-live. The coordinator links such a project to its clinic so its devices appear in the register; from then on, its device installs are recorded as jobs (**Plan installation**), and its stages show progress only. A stage never marks a device installed | The same installation must never be entered twice |
| Quiet hours | Timed reminders (12 h and 2 h) and the morning warranty and service alerts never ring at night or on a day that is not a working day: they wait for the next working morning (08:00; the morning check at 07:00). "Clinic stopped" reminders wait only for the night, not for the weekend. Alerts that a person's own action causes (a new call, a plan sent, a booking) go at once | Urgent alerts carry a sound and an email; a reminder at 02:00 or on a Friday teaches people to ignore them |
| The warranty alert is urgent | Red banner, sound and email, **one per clinic per morning**. Each alert needs an answer: **Book a check before it ends** or **Reviewed — nothing to do** (with a reason). When an engineer answers "Reviewed", you and the coordinator get a normal note with the reason. If an alert is still unanswered 7 days before the end, the coordinator gets one more urgent alert. A check booked from the alert carries **Check before** (the day before the earliest warranty end): the plan warns when its visit date is later, and the board shows the job in red if it is not booked 7 days before that date | A lost warranty is real money, and an answer shows someone looked |
| Service due | Each morning, Roots sends the engineers and the coordinator **one normal reminder per clinic** listing the devices due, with one tap: **Make a service job**. A Setup switch can make service jobs automatically instead; it is **off** until you answer Q9. Either way, routine services never ring as urgent | Your words were "service due reminders". Automatic jobs would add an approval for every routine service |
| "Clinic stopped" | Unanswered "Clinic stopped" jobs, plans and approved-but-not-booked jobs are reminded after **2 hours** instead of 12. The booking reminder also tells you that you can book as a stand-in | A clinic that cannot treat patients cannot wait half a day |
| Several warranties per device | Each warranty has its own basis (install, handover, invoice, delivery or activation date) | Brands count from different dates, and a fit-out is often invoiced months before handover |
| MK Roots warranty | Add device suggests **no** MK Roots warranty until you answer Q4. Once you confirm a length, Setup holds it and Add device pre-fills it | A pre-filled warranty would record a promise you have not confirmed |
| Default service intervals | Set per device category. They can be changed per device and in Setup (Q5) | The manufacturer's instructions always win |
| The signature locks the report | After the doctor signs, the report cannot change. Later remarks are added as **Note after signature** | What the doctor signed stays what Roots shows |
| The doctor's sign-off | Until you answer Q6, **only the doctor signs**, on every visit, site visits included. No stand-in and no phone confirmation counts. If the doctor cannot sign, the visit is saved with the reason and the job waits as **Waiting for sign-off** (amber) until an engineer who went collects the doctor's signature (within 7 days, or at a later visit of the same job). If that never happens, the coordinator or you close the job as **Closed — not signed**, with a reason (Q13). Q6 lists the stand-ins and the phone confirmation you can allow, each shown with its role everywhere ("signed by Mona, nurse"). **Please note:** a typed name records what the engineer says the doctor confirmed. It is good evidence of good faith, not proof that the doctor typed it. The real check is a call-back or the doctor's rating (1.6.1); meanwhile the board lists sign-offs worth a second look | You asked for the doctor's sign-off. Nothing else counts as one until you say so, and a job without it ends honestly instead of staying open forever |
| Requests the doctor adds later | The coordinator (or Reception, Q12) can add a request until the job is finished. The engineer checking the job can add one the doctor gives during the check call, before the plan is approved; it is marked "added during the check". After approval, a request added by the coordinator is marked "added after approval", and the engineers and whoever approved are told. The engineer can also add one on site. **Every** request needs a result at the visit, and every one appears on the sign-off summary | You said the doctor's requests stay with the job to the end |
| Findings on a site visit | Points to fix are sent to the project's department as an **ordinary Roots request** as soon as the report is saved, signed or not: urgent alert, 12 h reminder and Seen by. A tag on that project's stage shows them | It uses something everyone already knows, and it does not change Site's snag rules. Site never waits for a doctor's signature to start fixing |
| Parts to order | The engineer lists them on the plan. After approval, **Ask Admin & Reception to order** sends them an ordinary Roots request. The plan line then shows Ordered, In hand or Not available | No new ordering screen, and it works for old clinics that have no project |
| Parts used outside the plan | Each part used is marked "in the approved plan" or "not in the plan". A part not in the plan needs a reason, shows on the job and the board, and whoever approved is told | Approval is your control over every spend |
| Missing parts | Roots never blocks a visit for a missing part. It shows "Parts: 1 of 2 in hand" | The engineer may collect it on the way |
| Agent-only warning | If a plan has MK Roots opening a device that is under an agent-only warranty, the approver must tick "I accept this may affect the manufacturer's warranty". If someone edited a device's warranty details since the last approval, the approver must also tick that they saw the change | Makes the risk a conscious decision |
| Repeat fault | A finished job is never reopened. **Same problem again** starts a new job linked to the old one. A fault on the same device within 90 days shows a red **Repeat fault** word | Keeps an honest count of repeat failures |
| Photos | Photos are shrunk on the phone and their location data is removed. Photos taken with the camera are the normal case; a photo picked from the phone's gallery is marked **From gallery**, and a photo that arrives more than a day after the visit is marked late. Engineers cannot delete a photo once it is sent; the coordinator can, with a reason, and if the visit was signed you are told. **Please note:** photos show good faith, not proof | Fast on weak signal, private, and evidence stays honest about where it came from |
| Short numbers | **C-12** for a clinic, **D-1043** for a device, **J-87** for a job, from the record number | Easy to read out on the phone |
| Imported devices | Marked **Not checked on site yet** until an engineer confirms them at the clinic during a visit, or with a camera photo of the nameplate. Their warranty words carry "(from import, not checked)" everywhere, including the approval card | Old spreadsheets contain mistakes |
| After-sales on archived projects | Service jobs for a clinic continue after its fit-out project is archived. Only site visits and installation work tied to a project need the project to be live | After-sales runs for years |
| Lab and case jobs | Never get site visits | There is no clinic site to visit |
| Not in 1.6.0 | Not in the first release: "approved by phone" for urgent jobs (Q7), the doctor's "How did we do?" rating, X-ray licence expiry alerts (the licence fields are there), and Reception seeing every open call. They are listed for 1.6.1 if you want them | Keeps the first release small enough to finish well |

### 2.3 Open questions for you

> **Owner's answers (2026-10-15) — binding; they replace the recommendations below where they differ:**
> - **Q1 (site visits):** Visit 1 happens **when the site is handed over, before any modification** (as-is survey:
>   Installation records the existing state and plans the device points). Visit 2 happens **when the site has all the
>   connections needed — electricity, water, etc.** In stage terms: visit 1 is due at the project's start
>   (first stage / handover, created when the project starts, not at 100%); visit 2 after the stage that completes the
>   services connections ("MEP rough-in" in both templates). The builder updates §5.18, §6.9 and the T-tasks to match.
> - **Q6 (sign-off):** the **doctor only** — no stand-ins (a)–(e) and no phone confirmation (f). Visits the doctor could
>   not sign end as "Closed — not signed (reason)" per Q13; the points to fix still reach Site.
> - **Q8 (go-live):** **(b) after two-step sign-in** — Installation is release 1.6.
> - **Q12 (who logs calls):** **(b)** the coordinator **and** Admin & Reception staff.
> - All other questions: the recommended answers apply.

None of these blocks the build. Each one has a recommended answer and says what happens without an answer.

1. **Which two project stages trigger the two site visits, what does each visit do, and what do you call it?**
   Different stage templates may word the same stage differently, so Setup asks for the stage in each template.
   *Recommended:*
   - Visit 1 after **"MEP rough-in"**, before walls and floors are closed. It is a **check** visit: every device's
     power, earthing, water, air, suction, drain, data point, floor box, wall fixing and X-ray room shielding.
   - Visit 2 after **"Final MEP and device points"**. It is an **install** visit: install, test and hand over the
     devices.
   - **Short jobs.** The Site spec's second template, "Short job (4 stages)", has only Survey, Demolition, MEP rough-in
     and Finishing, with no "Final MEP and device points". *Recommended:* visit 2 after **"Finishing"**. You said the
     stages are the same in every project, so please confirm this, or say that short jobs get no visit 2.

   Suggested names: "Services rough-in check" and "Pre-handover install & commissioning". *Without an answer: Setup shows
   "Not chosen yet", no site visit is created automatically, and nothing else is blocked. The coordinator can still
   plan any site visit by hand. When the stages are entered, Setup pre-selects "check" for visit 1 and "install" for
   visit 2, and "Finishing" as the Short job's visit 2 stage, and whoever enters them confirms. If you say short jobs
   get no visit 2, Setup ticks **No visit 2 for this template** instead (logged, and the other of you is told). A
   template with neither a stage nor that tick makes its projects show "No stage matched", which the board lists for
   the coordinator to decide project by project.*

   **Also: may a project ever skip the two visits?** *Recommended: only with a reason, and you are told. Without an
   answer: that is how 1.6 works (2.2).*
2. **Can you send one anonymised sample of each old-device spreadsheet layout, even 10 rows?** The import works with
   any layout, because the columns are matched on screen. A sample with your real layout lets the builder test your
   merged cells, Arabic headers and date style. **Anonymised** means: keep the sheet, the column headers, the merged
   cells, the date style and the device columns (category, brand, model, serial, dates) exactly as they are, and replace
   clinic names, doctors' names, phones and addresses with made-up ones ("Clinic 1", "Dr A", "01000000001"). The
   coordinator can do this in Excel in a few minutes. *Recommended: before the build starts. The development copy
   holds demo data and these anonymised samples only (12.2), so real names and phones never go there. Your real,
   un-anonymised files are checked only on your test copy on the laptop, where they stay until your acceptance and are
   then removed (8.8); they go to the cloud only for the real imports after go-live. Without samples: the import is
   tested on made-up files, and your first real import is a check-only run on your test copy.*
3. **Must site visits go through approval like repairs?** *Recommended: yes, one tap. Without an answer: yes. The Setup
   switch "Site visits need approval" can turn it off for site visits only; the plan (date, people, tools, papers) is
   still written either way, and you are told when the switch changes.*
4. **Does MK Roots give its own workmanship warranty on installations, and for how long?** *Recommended: if it does, 12
   months from handover. Without an answer: Roots suggests no MK Roots warranty on new devices; engineers can still add
   one by hand when a paper shows it. When you confirm a length, it is set in Setup and Add device pre-fills it.*
5. **Please confirm the default service intervals.**
   - 6 months: chair units, compressors, suction units and water treatment.
   - 12 months: autoclaves, X-ray, OPG, CBCT, sensors and scanners, CAD/CAM and printers, motors, microscopes and lasers,
     and power protection.
   - No regular service: small hand-held devices.

   *Without an answer: these defaults are used. Each device and each category can be changed later.*
6. **Who may sign instead of the doctor, and what counts when nobody can sign?** Your answer (I16) asks for the
   doctor's sign-off. Roots can also allow any of these, each shown with its role on every report:
   - (a) a nurse or assistant;
   - (b) the clinic manager;
   - (c) a clinic representative (site visits only);
   - (d) an MK Roots site engineer (check site visits only; they confirm with their own Roots account on their own
     phone, never on the Installation engineer's);
   - (e) "Other";
   - (f) **phone confirmation**: when nobody could sign, the coordinator calls the doctor and records "Confirmed by
     phone with Dr Hany, 15/10". The visit then counts as confirmed without a signature, and shows "confirmed by
     phone" everywhere.

   **And for site visits:** your answer about the sign-off was about service visits. Site visits happen during
   construction, when the doctor is usually not on site. Does a **check** visit (visit 1) need the doctor's signature
   at all? An **install** visit hands the devices over to the doctor, so it should.

   *Recommended: (a) and (b) with a reason; (c) on site visits with a reason; (d) on check visits, instead of the
   doctor; (f) yes; never (e).*

   *Without an answer: only the doctor signs, on every visit, site visits included, and (a) to (f) all stay off. A visit
   the doctor did not sign waits for an engineer who went to collect the signature (within 7 days, or at a later visit
   of the same job); otherwise the job ends as "Closed — not signed" (Q13). **Please note what this means for site
   visits:** because the doctor is rarely on a construction site, almost every check visit will end as Waiting for
   sign-off and then be closed "not signed — doctor not on site". The points to fix still reach Site at once, so no
   work waits. Only you can switch (a) to (f) on, in Setup.*
7. **For a clinic that cannot treat patients, may an engineer go after you approve on the phone, with a confirmation in
   Roots afterwards?** *Recommended: not in the first release; use the 2-hour reminder and the two-tap approval
   instead. Without an answer: not built. It is a 1.6.1 candidate.*
8. **When should Installation go live?** Building and testing Installation (tasks T0–T18) takes roughly **4–6 weeks**
   from the day 1.4 is released, plus your acceptance on the test copy. The cloud move comes about 1–2 weeks after 1.4
   is released, and two-step sign-in no earlier than 14 days after the move (Stage 2–3 spec).
   - **(a) After the cloud move, before two-step sign-in.** Installation would be 1.5 and two-step 1.6, which changes
     the Site spec's version chain. Installation could go live no earlier than 7 days after the move, and two-step
     would then wait until Installation has run 5 working days. To keep two-step's date, Installation would have to be
     built and accepted in about 1–2 weeks, so in practice **two-step would be about 3–5 weeks late**. Meanwhile,
     doctors' names and phones, their typed signatures and clinic photos would sit on the internet-facing server with
     only the Cloudflare email code and passwords protecting them.
   - **(b) After two-step sign-in** (recommended). Installation is 1.6; two-step stays 1.5 and keeps its date; the Site
     spec's chain is unchanged. Installation is built at the same time and goes live once 1.5 has run 5 working days.
     Because the build takes weeks anyway, this costs little or no time unless two-step itself is late, and the new
     personal data arrives only once two-step protects every account.
   - **(c) Before the cloud move.** Installation would be 1.4, the cloud build 1.5 and two-step 1.6. The move would wait
     weeks for Installation, and field work would wait for the office Wi-Fi until the move (10.6).

   *Without an answer: (b).*
9. **Should routine services become jobs by themselves, and do they need your approval?** *Recommended: no. Roots sends
   one reminder per clinic, and an engineer or the coordinator taps Make a service job, which then goes through the
   normal approval. Without an answer: that.* If you say yes, Setup's "Make service jobs automatically" is switched on;
   the jobs still arrive as normal notifications, never urgent ones.
10. **Your brief says engineers check "everything on the project details". Your rule C11 keeps departments apart. Which
    parts of a Site project may Installation read?**
    - (0) the summary view (name, doctor, phase and stages) of every fit-out project from the day it is created;
    - (a) the project's details text;
    - (b) its papers, such as the quotation, drawings and device layout;
    - (c) its problems.

    *Recommended: (0), (a) and (b), read-only, with every opening recorded in Seen by. Without an answer: (0) only, plus
    the papers that the project's department or oversight tick **Shared with Installation**, one paper at a time.*
11. **If a doctor rings an engineer directly, may the engineer open the job himself, or must he pass it to the
    coordinator or Reception?** *Recommended: the engineer may open it and start checking; the coordinator gets an
    urgent alert and can cancel it. Without an answer: the engineer types the call into Roots, and it goes to the
    coordinator as **Passed to the coordinator**; the coordinator sends it on to Installation in one tap. A Setup switch
    turns on the recommended way when you say yes.*
12. **In your brief, requests come "from the coordinator or the admin", and "we will forward the request". Who is "the
    admin"?** In Roots, "admin" is the coordinator's own role.
    - **(a) You and the coordinator only** (the words read literally). Only the two of you type doctors' calls into
      Roots.
    - **(b) Also the Admin & Reception staff.** Their department gets the **Service calls** tool: they type the call,
      follow the calls their department sent, see a short clinic lookup, and answer the engineers' questions for the
      caller (3.3).

    *Recommended: whichever matches how calls really reach MK Roots; if Reception answers the clinic phone, (b) saves
    the coordinator retyping every call. Without an answer: (a). The Service calls tool is built but stays switched off
    for every department, so Reception sees nothing of Installation; when you say yes, the coordinator switches it on
    for Admin & Reception in Setup → Departments & tools.*
13. **Who may close a job without the doctor's sign-off?** Sometimes the doctor refuses to sign, cannot be reached, or
    disputes the work. Without a way to end such a job, it would stay amber on the board forever.
    - **(a) You or the coordinator**, with a required reason (refused, could not reach the doctor, doctor not on site,
      disputes the work, other) and a note. The job reads **Closed — not signed (reason)**, never Done, and stays on the
      board's "Closed without sign-off" list for 30 days. When the coordinator closes one, you are told.
    - **(b) Only you.**

    *Recommended and without an answer: (a). Only you can change it to (b) in Setup.*
14. **Should Site wait for Installation visit 1?** Visit 1 checks the device points before partitions close the walls.
    But its job starts only when the stage reaches 100%, and then needs a check, a plan, approval and a booking, while
    Site can start the next stage at once.
    - **(a) A warning.** While visit 1 is not done, Site sees "Installation visit 1 not done yet" on its later stages
      and is asked "Save anyway?" before moving one above 0%.
    - **(b) A hold.** Site cannot move a later stage above 0% until visit 1 is done, marked "Not needed", or released by
      you or the coordinator.
    - **(c) Plan visit 1 earlier.** Roots creates visit 1's job when its stage reaches the "Coming up" point (80%), so it
      is checked, planned and approved in advance and booked for the day the stage should finish. The visit itself
      still happens after the stage is done.

    *Recommended: (a) and (c). Without an answer: (a) only, plus a "Visit by" date 3 working days after the stage
    reaches 100% (Setup), shown in red on the board once it has passed. (c) is a Setup switch that stays off until you
    say yes. (b) changes how Site saves its stages, so it is not in 1.6.0; it is a 1.6.1 candidate if you choose it.*

---

## 3. Who sees and does what

Roots checks every rule below on the server; hiding a button is never the only protection. If a tool is switched off for
a department in Setup → Departments & tools, its people cannot use it, and Roots refuses it even through a direct link.
As today, the coordinator and you can always use every tool. The builder's detail is in 14.3.

### 3.1 The team: engineers only, no lead

- An **engineer** is an active person in the Installation Engineers department.
- There is no lead. Every engineer receives every Installation alert and can do every engineer action.
- The live system may still list "Mona (Installation lead)". Before go-live, the coordinator changes her to member in
  Setup → People; this is a line in the go-live runbook. (The demo data keeps her as lead, so the older tests keep
  working.)
- Installation alerts go to **every active engineer**, never "only to the leads". If you ever appoint an Installation
  lead, the engineers keep receiving their jobs.
- On Installation's own projects, verifying work and marking a project Delivered stay with the coordinator and you, as
  today (ruling R4).

### 3.2 The matrix

| What | Engineer | Coordinator | CEO (you) | Reception ("Service calls", only if switched on, Q12) | Project's own department (e.g. Site) | Everyone else |
|---|---|---|---|---|---|---|
| See clinics, devices, warranties, histories and papers | All | All | All | Only a short lookup while sending a call (3.3) | No | No |
| Add or edit clinics, devices and warranties | Yes | Yes | Yes | A new clinic only, while sending a call (flagged "check details") | No | No |
| Mark "Details checked on site" (at the clinic, or with a camera photo of the nameplate), change a device's status, move or replace a device | Yes | Yes | Yes | No | No | No |
| Void or merge clinics, devices and warranties; link a project to a clinic | No | Yes | Yes | No | No | No |
| Import spreadsheets | Upload and check | Yes, including Import and Undo | Yes, including Import and Undo | No | No | No |
| Send a new job | Passes the call to the coordinator (or sends it, if you say yes to Q11) | Yes | Yes | Yes | No | No |
| **Plan installation** for a project's planned or delivered devices | Yes | Yes | Yes | No | No | No |
| Add a doctor's request to a job until it is finished | While checking it, before the plan is approved (from the check call), and through the visit report (on site) | Yes | Yes | On calls its department sent | No | No |
| Take a job, ask a question, write and send a plan | Yes | Yes | Yes | Answers the questions addressed to it, on calls its department sent | No | No |
| Approve, return or decline a plan | No | Yes, not their own | Yes, not their own | No | No | No |
| Book, move or re-assign a visit | Can ask to move | Yes | As a stand-in only | No | No | No |
| Start a visit, report it, collect the sign-off | The engineers booked on it (a helper is recorded as "went") | Yes | Yes | No | No | No |
| Cancel a job | No | Yes | Yes | Its department's call, while still New | No | No |
| Close a "Needs another visit" job without another visit | No | Yes | Yes | No | No | No |
| Record "Confirmed by phone with Dr …" (only once you allow it, Q6) | No | Yes | Yes | No | No | No |
| Close a job without the doctor's sign-off, with a reason (**Closed — not signed**) | No | Yes, you are told (Q13) | Yes | No | No | No |
| Follow a job | All jobs | All | All | Calls its department sent (3.3) | No | No |
| Answer a warranty or service alert | Yes ("Reviewed" or "Skip" tells you and the coordinator) | Yes | Yes | No | No | No |
| Enter the two visit stages; Installation settings | No | Yes (you are told) | Yes (the coordinator is told) | No | No | No |
| Allow stand-in signers or phone confirmation (Q6); choose who may close without sign-off (Q13) | No | No | Yes | No | No | No |
| Pick a stage for one project (only when "No stage matched"), switch its site visits off, mark a visit "Not needed" | No | Yes, with a reason (you are told) | Yes, with a reason | No | No | No |
| Tick a project paper **Shared with Installation** | No | Yes | Yes | No | Yes, for papers of its own projects | No |
| Read the papers shared with Installation | Yes | Yes | Yes | No | Its own, as today | No |
| See the site-visit tag on a project's stages | Through Installation's own view (3.3) | Yes | Yes | No | Own projects only | No |
| Delete a visit photo (with a reason; the record is kept) | No | Yes (you are told if the visit was signed) | No | No | No | No |

### 3.3 What other departments see (exact lists)

**Reception.** This applies only once its Service calls tool is switched on (Q12); until then Reception sees nothing of
Installation except the ordinary part-order requests sent to it. Reception sees only what is listed here.
- **The lookup while sending a call.** It searches after 3 letters (or 6 phone digits) and shows at most 10 clinics. For
  a clinic: name, doctor, area and phone. For each of its devices: device type, brand, model, room, and "In warranty:
  yes / no".
- **Its department's calls.** Number, clinic, doctor, kind, urgency word, status word, visit date and time, the
  engineers' first names, the last update, and Seen by on calls it sent.
- **Messages.** Only the questions and answers addressed to the caller ("for the caller"). Engineers' notes and your and
  the coordinator's questions to the engineers stay inside Installation.
- **Its own uploads.** The photos and files it attached to its own calls.
- **When a plan is declined,** only the line the approver writes under "What to tell the doctor".
- **Not shown.** Never plans, prices, serials, decline reasons, papers, visit photos, internal messages, or the doctor's
  signature. Its notifications and emails carry only the fields above (status word, date and time, first names).

**Ordinary Roots requests sent to Reception** (part orders) work as every request does today.

**The project's own department (Site, by default).** On its own project's Stages tab, next to each chosen stage, it sees
one tag with:
- "Installation visit 1" or "Installation visit 2", and the visit's name;
- the status word, the booked date and time, and the engineers' first names;
- the result word and the points to fix, each with its photos and a link to the Roots request that carries them.

While visit 1 is not done, the stages after visit 1's stage also show "Installation visit 1 not done yet", and moving
one of them above 0% asks "Save anyway?" (Q14). Nothing else from Installation is shown, and its notifications carry only these fields. Its heads (with no lead, all its
people) get a normal notification when a visit is booked, moved or finished.

**Installation looking at another department's project.** Installation never opens that project itself. It sees a
**summary view** of:
- every live fit-out project of the visit departments (Site, by default), from the day it is created (2.2, Q10);
- any other project that has an Installation device, job or visit.

The summary view holds:
- the project's name, doctor, phase, department name and job type;
- the project's stages: name, progress and dates, plus the two marked visit stages;
- Installation's own clinic, devices and jobs for it;
- the project papers ticked **Shared with Installation** (read-only; each opening is recorded in Seen by).

Until you answer Q10, it never sees the project's details text, other papers, submissions, team, problems or money.

**Everyone else** (Accounting, Marketing, Sales, Design and the others) is refused on every Installation page and
action. Marketing's existing photo requests to Installation ("Devices installed and running", "Team in MK Roots vests
installing") are unchanged. Visit photos are never copied to Marketing.

### 3.4 Archived projects, lab jobs and people changes

- **Archived projects.** A site visit or installation job tied to a project refuses new work while that project is
  archived: "This project is archived. Ask the coordinator to restore it first." Repairs, services and warranty checks
  belong to the **clinic**, so they continue for years after the project is archived.
- **Lab and case jobs** (job type "lab") never get site visits. Their devices can still be in the register (clinic kind
  "Lab").
- **People changes.** If an engineer with booked visits is switched off or moved to another department:
  - the visits appear on the board under **Visits to reassign**, and the coordinator is told once;
  - nothing is reassigned automatically;
  - they cannot start a new visit;
  - if they were moved to another department, a report they saved on their phone for a visit in the last 14 days that
    they were booked on (or went to) is still received and kept, and goes to the coordinator to accept, so a doctor's
    signature is never thrown away;
  - a switched-off person's phone cannot send at all, so before switching an engineer off, the coordinator checks that
    their phone shows "All sent" (a runbook line).

### 3.5 Company email and the name Roots

- Accounts use company addresses only (ruling C5). Installation uses the allowed domains set in Setup → Email and never
  assumes one.
- Every screen, email subject and printed page says **Roots** (ruling C12). Technical names that nobody sees keep
  "dentflow" (14.3).

### 3.6 The three new tools

| Tool | What it does | Switched on for |
|---|---|---|
| **Jobs** | Service, repair, installation, warranty-check and site-visit jobs: checks, plans for approval, visits and the doctor's sign-off | Installation Engineers |
| **Clinics & devices** | Clinics, devices, warranties, service due, histories, papers and the import of old devices | Installation Engineers |
| **Service calls** | Pass a doctor's call to Installation and follow the calls your department sent | Nobody until you answer Q12 (then Admin & Reception) |

- **Jobs** and **Clinics & devices** can be on in **one department only** (Installation Engineers). Setup refuses to
  switch them on for a second department, so every alert and link points to one place. **Service calls** can be on in
  any department that takes calls, once you say so (Q12).
- Installation keeps its existing tools: Stages, Papers, Requests, Problems, Photos and Snags for us. **Which to use:**
  work on devices at a clinic is always a job; Installation's own projects carry on for other work and for projects
  open at go-live, and their stages never mark a device installed (2.2, 5.19).
- Installation people land on **Jobs** when they sign in. Reception's first tab stays what it was before Installation.

---

## 4. Data model and routes (for the builder)

**In plain words.** Roots keeps clinics, devices, warranties and each device's and clinic's history. It keeps jobs, with
the doctor's requests, the engineer's plans (every version), visits, parts, photos, papers and signatures. It also keeps
warranty and service alerts with their answers, every import with what each row did, and which project papers are
shared with Installation. All of this lives in new tables, so nothing that exists today is changed, and the previous
version of Roots still runs on the same data.

### 4.1 Ground rules

These follow the Stage 1 rules (17.8 there), the global constraints and Site spec 17.2:
- **Additive only.** Everything is added and idempotent at every start, in one marked
  `// ===== INSTALLATION =====` section of `server.js`, after the site section.
- **No column is added to any existing table** (not even `levels` or `files`). No table is rebuilt or renamed, and there
  is no new `files.kind`, `users.role` or `requests.status`. The project → clinic link, the per-project visit stages and
  the "Shared with Installation" ticks live in the new tables `inst_project_links` and `inst_shared_files`.
- **Statuses are checked in code.** Statuses, kinds, codes and units are checked against constant lists in code, never
  with `CHECK`. Any other value answers 400; any other move answers 409 with a plain message.
- **Nothing is deleted.** Wrong rows are voided (`voided_by`, `voided_at`, `void_reason`), merged (`merged_into`) or
  switched off (`active=0`). Lists hide voided rows unless oversight ticks "Show voided". There are two exceptions, and
  both remove a photo **file** and keep its row: the coordinator's photo delete (`deleted_by`, `deleted_at`,
  `delete_reason`), and the 03:30 cleanup of photos never attached after 30 days (`deleted_by` NULL, `deleted_at`,
  `delete_reason` "Never attached (30 days)"; 11.3 change 9). No `inst_*` row is ever deleted.
- **Foreign keys to rows the app hard-deletes.** `foreign_keys` is ON (`server.js:85`). Files (`server.js:1372`), Calls
  log rows (`1850`), levels (`1251`) and, rarely, departments (`1792`) are hard-deleted. So every reference to them from
  a new table is nullable with `ON DELETE SET NULL`. This keeps a delete from failing with a 500, both in 1.6 and on a
  1.5 rollback. `deptUsage()` (`server.js:503`) also counts `inst_jobs.from_department_id`, so a department used by
  Installation is hidden, never deleted.
- **Dates.** Days are stored as local `YYYY-MM-DD` text (`localDay`, Cairo time) and compared as text. Timestamps use the
  existing `now()`. A visit's real-world day is `inst_visits.visit_day` (14.6.7).
- **Digits.** Every phone, serial and search input is passed through one helper, `westernDigits()`, which turns
  Arabic-Indic (٠–٩) and Persian (۰–۹) digits into Western digits. The import uses the same helper. Only Western digits
  are stored.
- **Project references.** A `project_id` on a device, a job or an import row must name a project (live or archived, not
  deleted) whose `inst_project_links` row has `clinic_id` equal to the record's clinic; a job with origin `snag` may name
  the snag's project instead. Site-visit and install jobs also need the project to be live (`liveProject`). Anything else
  answers 400 with **one** message for both "no such project" and "not linked to this clinic" ("Choose a project linked
  to this clinic."), as the A13 pattern in `POST /api/requests` does, so ids cannot be probed. Only oversight (and Roots
  itself, 4.4) creates link rows.
- **Short numbers come from the row id.** C-12 for a clinic, D-1043 for a device, J-87 for a job. Visits are numbered
  within their job ("J-87 · visit 2", `UNIQUE(job_id, seq)`, `MAX+1` inside the insert transaction).

### 4.2 Changes to existing tables

None. The small code changes to existing routes are listed in 11.3.

### 4.3 New tables

```sql
CREATE TABLE IF NOT EXISTS inst_clinics (id INTEGER PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'clinic', name TEXT NOT NULL,
  doctor TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', phone2 TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', map_link TEXT NOT NULL DEFAULT '', hours TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '', check_details INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT 'manual',
  import_id INTEGER, active INTEGER NOT NULL DEFAULT 1, merged_into INTEGER REFERENCES inst_clinics(id),
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL,
  voided_by INTEGER REFERENCES users(id), voided_at TEXT, void_reason TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_inst_clinics_name ON inst_clinics(name);

CREATE TABLE IF NOT EXISTS inst_clinic_events (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id),
  action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', detail TEXT, other_clinic_id INTEGER REFERENCES inst_clinics(id),
  project_id INTEGER REFERENCES projects(id), import_id INTEGER, user_id INTEGER REFERENCES users(id),
  source TEXT NOT NULL DEFAULT 'manual', created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_inst_clinic_events ON inst_clinic_events(clinic_id, created_at);

CREATE TABLE IF NOT EXISTS inst_project_links (project_id INTEGER PRIMARY KEY REFERENCES projects(id),
  clinic_id INTEGER REFERENCES inst_clinics(id), visits TEXT NOT NULL DEFAULT 'on', visits_off_reason TEXT NOT NULL DEFAULT '',
  visit1_level_id INTEGER REFERENCES levels(id) ON DELETE SET NULL, visit2_level_id INTEGER REFERENCES levels(id) ON DELETE SET NULL,
  visit1_skip TEXT NOT NULL DEFAULT '', visit2_skip TEXT NOT NULL DEFAULT '', armed_at TEXT NOT NULL, devices_prompted_at TEXT,
  linked_by INTEGER REFERENCES users(id), linked_at TEXT, updated_by INTEGER REFERENCES users(id), updated_at TEXT);
CREATE INDEX IF NOT EXISTS idx_inst_links_clinic ON inst_project_links(clinic_id);

CREATE TABLE IF NOT EXISTS inst_shared_files (id INTEGER PRIMARY KEY, file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
  project_id INTEGER NOT NULL REFERENCES projects(id), file_title TEXT NOT NULL DEFAULT '',
  shared_by INTEGER REFERENCES users(id), shared_at TEXT NOT NULL, unshared_by INTEGER REFERENCES users(id), unshared_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_inst_shared ON inst_shared_files(file_id) WHERE unshared_at IS NULL AND file_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inst_shared_project ON inst_shared_files(project_id);

CREATE TABLE IF NOT EXISTS inst_categories (key TEXT PRIMARY KEY, label TEXT NOT NULL, service_months INTEGER, counter_kind TEXT,
  needs TEXT NOT NULL DEFAULT '', xray INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE IF NOT EXISTS inst_devices (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id),
  project_id INTEGER REFERENCES projects(id), parent_id INTEGER REFERENCES inst_devices(id), category TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', serial TEXT NOT NULL DEFAULT '', serial_key TEXT NOT NULL DEFAULT '',
  serial_unknown INTEGER NOT NULL DEFAULT 0, udi TEXT NOT NULL DEFAULT '', year_made INTEGER, room TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'in_use', status_note TEXT NOT NULL DEFAULT '', replaced_by_id INTEGER REFERENCES inst_devices(id),
  supplied_by TEXT NOT NULL DEFAULT 'unknown', channel TEXT NOT NULL DEFAULT 'unknown', agent_name TEXT NOT NULL DEFAULT '',
  agent_phone TEXT NOT NULL DEFAULT '', invoice_no TEXT NOT NULL DEFAULT '', invoice_date TEXT, delivery_date TEXT, install_date TEXT,
  expected_delivery_date TEXT, expected_install_date TEXT,
  handover_date TEXT, installed_by TEXT NOT NULL DEFAULT 'unknown', installer_names TEXT NOT NULL DEFAULT '', firmware TEXT NOT NULL DEFAULT '',
  it_note TEXT NOT NULL DEFAULT '', power_protection TEXT NOT NULL DEFAULT 'unknown', earthing_checked TEXT NOT NULL DEFAULT 'unknown',
  water_source TEXT NOT NULL DEFAULT 'unknown', site_needs TEXT NOT NULL DEFAULT '',
  xray_licence_no TEXT NOT NULL DEFAULT '', xray_licence_expiry TEXT, xray_last_qa TEXT,
  service_months INTEGER, service_by TEXT NOT NULL DEFAULT 'either', counter_kind TEXT, last_counter REAL,
  last_service_date TEXT, next_service_date TEXT, service_alerted_for TEXT, expected_alerted_for TEXT, item_code TEXT,
  verified_by INTEGER REFERENCES users(id), verified_at TEXT, verified_visit_id INTEGER, verified_how TEXT,
  possible_dup_of INTEGER REFERENCES inst_devices(id), possible_dup_reason TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual', import_id INTEGER, import_row INTEGER,
  notes TEXT NOT NULL DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL,
  voided_by INTEGER REFERENCES users(id), voided_at TEXT, void_reason TEXT NOT NULL DEFAULT '', merged_into INTEGER REFERENCES inst_devices(id));
CREATE INDEX IF NOT EXISTS idx_inst_devices_clinic ON inst_devices(clinic_id);
CREATE INDEX IF NOT EXISTS idx_inst_devices_serial ON inst_devices(serial_key);
CREATE INDEX IF NOT EXISTS idx_inst_devices_next ON inst_devices(next_service_date);
CREATE INDEX IF NOT EXISTS idx_inst_devices_project ON inst_devices(project_id);
CREATE INDEX IF NOT EXISTS idx_inst_devices_import ON inst_devices(import_id);

CREATE TABLE IF NOT EXISTS inst_warranties (id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES inst_devices(id),
  kind TEXT NOT NULL, provider TEXT NOT NULL DEFAULT '', basis TEXT NOT NULL DEFAULT 'install', start_date TEXT, months INTEGER, end_date TEXT,
  scope TEXT NOT NULL DEFAULT 'parts_labour', terms TEXT NOT NULL DEFAULT '', agent_only INTEGER NOT NULL DEFAULT 0,
  needs_activation INTEGER NOT NULL DEFAULT 0, activated_on TEXT, reference TEXT NOT NULL DEFAULT '', visit_part_id INTEGER,
  status TEXT NOT NULL DEFAULT 'active', alerted_for TEXT, import_id INTEGER,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL,
  voided_by INTEGER REFERENCES users(id), voided_at TEXT, void_reason TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_inst_warranties_end ON inst_warranties(status, end_date);
CREATE INDEX IF NOT EXISTS idx_inst_warranties_device ON inst_warranties(device_id);

CREATE TABLE IF NOT EXISTS inst_device_events (id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES inst_devices(id),
  event_date TEXT NOT NULL, action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', detail TEXT, job_id INTEGER, visit_id INTEGER,
  import_id INTEGER, user_id INTEGER REFERENCES users(id), source TEXT NOT NULL DEFAULT 'manual', client_created_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_inst_dev_events ON inst_device_events(device_id, event_date);

CREATE TABLE IF NOT EXISTS inst_jobs (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, origin TEXT NOT NULL,
  clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id), project_id INTEGER REFERENCES projects(id), site_visit_no INTEGER,
  site_mode TEXT, due_by TEXT, due_reason TEXT NOT NULL DEFAULT '',
  level_id INTEGER REFERENCES levels(id) ON DELETE SET NULL, snag_id INTEGER, alert_id INTEGER, follow_up_of INTEGER REFERENCES inst_jobs(id),
  log_id INTEGER REFERENCES logs(id) ON DELETE SET NULL, title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new', status_at TEXT NOT NULL, urgency INTEGER NOT NULL DEFAULT 3,
  caller_name TEXT NOT NULL DEFAULT '', caller_phone TEXT NOT NULL DEFAULT '', best_time TEXT NOT NULL DEFAULT '', intake_note TEXT NOT NULL DEFAULT '',
  from_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL, created_by INTEGER REFERENCES users(id),
  taken_by INTEGER REFERENCES users(id), taken_at TEXT, current_plan_id INTEGER, approved_plan_id INTEGER, remind_key TEXT,
  cancel_reason TEXT NOT NULL DEFAULT '', sender_note TEXT NOT NULL DEFAULT '', cancelled_by INTEGER REFERENCES users(id), cancelled_at TEXT,
  close_note TEXT NOT NULL DEFAULT '', unsigned_reason TEXT NOT NULL DEFAULT '', closed_by INTEGER REFERENCES users(id), closed_at TEXT,
  done_at TEXT, client_created_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ux_inst_site_visit ON inst_jobs(project_id, site_visit_no)
  WHERE site_visit_no IS NOT NULL AND status NOT IN ('cancelled','declined');
CREATE INDEX IF NOT EXISTS idx_inst_jobs_status ON inst_jobs(status);
CREATE INDEX IF NOT EXISTS idx_inst_jobs_clinic ON inst_jobs(clinic_id);
CREATE INDEX IF NOT EXISTS idx_inst_jobs_project ON inst_jobs(project_id);

CREATE TABLE IF NOT EXISTS inst_job_devices (job_id INTEGER NOT NULL REFERENCES inst_jobs(id), device_id INTEGER NOT NULL REFERENCES inst_devices(id),
  note TEXT NOT NULL DEFAULT '', added_by INTEGER REFERENCES users(id), added_at TEXT NOT NULL,
  removed_by INTEGER REFERENCES users(id), removed_at TEXT, PRIMARY KEY(job_id, device_id));

CREATE TABLE IF NOT EXISTS inst_job_lines (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id), kind TEXT NOT NULL,
  text TEXT NOT NULL, qty REAL, unit TEXT, part_no TEXT NOT NULL DEFAULT '', device_id INTEGER REFERENCES inst_devices(id),
  source TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', state_note TEXT NOT NULL DEFAULT '', link_id INTEGER,
  supplier TEXT NOT NULL DEFAULT '', expected_date TEXT, request_id INTEGER,
  plan_answer TEXT, plan_note TEXT NOT NULL DEFAULT '', plan_id INTEGER, added_how TEXT NOT NULL DEFAULT 'intake', added_visit_id INTEGER,
  sort INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id), updated_at TEXT);
CREATE INDEX IF NOT EXISTS idx_inst_lines_job ON inst_job_lines(job_id, kind);

CREATE TABLE IF NOT EXISTS inst_plans (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id), version INTEGER NOT NULL,
  author_id INTEGER NOT NULL REFERENCES users(id), found TEXT NOT NULL DEFAULT '', cause TEXT NOT NULL DEFAULT '', fix TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL, outcome_note TEXT NOT NULL DEFAULT '', cover TEXT NOT NULL DEFAULT 'unknown', price_note TEXT NOT NULL DEFAULT '',
  price_agreed INTEGER, no_visit INTEGER NOT NULL DEFAULT 0, visit_date TEXT, time_from TEXT, time_to TEXT, duration_hours REAL,
  visits_needed INTEGER NOT NULL DEFAULT 1, fix_by TEXT, people TEXT NOT NULL DEFAULT '[]', note_to_approver TEXT NOT NULL DEFAULT '',
  devices_snapshot TEXT NOT NULL DEFAULT '[]', lines_snapshot TEXT NOT NULL DEFAULT '[]', asks_snapshot TEXT NOT NULL DEFAULT '[]',
  warranty_snapshot TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'sent', approval_mode TEXT NOT NULL DEFAULT 'decided', decided_by INTEGER REFERENCES users(id), decided_at TEXT,
  decision_note TEXT NOT NULL DEFAULT '', sender_note TEXT NOT NULL DEFAULT '',
  warranty_changed_ack INTEGER NOT NULL DEFAULT 0, warranty_edits_ack INTEGER NOT NULL DEFAULT 0, agent_only_ack INTEGER NOT NULL DEFAULT 0,
  client_created_at TEXT, created_at TEXT NOT NULL, UNIQUE(job_id, version));

CREATE TABLE IF NOT EXISTS inst_job_msgs (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id),
  author_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL, audience TEXT NOT NULL DEFAULT 'internal', body TEXT NOT NULL,
  client_created_at TEXT, created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS inst_job_events (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id), visit_id INTEGER,
  user_id INTEGER REFERENCES users(id), action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', detail TEXT, client_created_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_inst_job_events ON inst_job_events(job_id, created_at);

CREATE TABLE IF NOT EXISTS inst_visits (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id), seq INTEGER NOT NULL,
  plan_id INTEGER, status TEXT NOT NULL DEFAULT 'booked', planned_date TEXT NOT NULL, time_from TEXT, time_to TEXT, duration_hours REAL,
  book_note TEXT NOT NULL DEFAULT '', booked_by INTEGER REFERENCES users(id), booked_at TEXT NOT NULL,
  move_count INTEGER NOT NULL DEFAULT 0, move_reason TEXT NOT NULL DEFAULT '',
  started_by INTEGER REFERENCES users(id), started_at TEXT, client_started_at TEXT, no_before_reason TEXT NOT NULL DEFAULT '',
  reported_by INTEGER REFERENCES users(id), reported_at TEXT, client_reported_at TEXT, visit_day TEXT, visit_day_flag INTEGER NOT NULL DEFAULT 0,
  work_done TEXT NOT NULL DEFAULT '', findings TEXT NOT NULL DEFAULT '', tests TEXT NOT NULL DEFAULT '', outcome TEXT,
  next_steps TEXT NOT NULL DEFAULT '', agent_ticket TEXT NOT NULL DEFAULT '', could_not_reason TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT NOT NULL DEFAULT '', late INTEGER NOT NULL DEFAULT 0, decision_reason TEXT NOT NULL DEFAULT '',
  decision_note TEXT NOT NULL DEFAULT '', decided_by INTEGER REFERENCES users(id), decided_at TEXT, missing_notified TEXT, reassign_notified TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(job_id, seq));
CREATE INDEX IF NOT EXISTS idx_inst_visits_date ON inst_visits(status, planned_date);

CREATE TABLE IF NOT EXISTS inst_visit_people (visit_id INTEGER NOT NULL REFERENCES inst_visits(id), user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL, added_by INTEGER REFERENCES users(id), added_at TEXT NOT NULL, removed_by INTEGER REFERENCES users(id), removed_at TEXT,
  PRIMARY KEY(visit_id, user_id, role));

CREATE TABLE IF NOT EXISTS inst_visit_devices (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES inst_visits(id),
  device_id INTEGER NOT NULL REFERENCES inst_devices(id), client_key TEXT NOT NULL DEFAULT '', result TEXT NOT NULL,
  work_note TEXT NOT NULL DEFAULT '', counter_value REAL, counter_unit TEXT, next_service_date TEXT, next_service_reason TEXT NOT NULL DEFAULT '',
  verified_on_site INTEGER NOT NULL DEFAULT 0, firmware_after TEXT NOT NULL DEFAULT '', left_off_unsafe INTEGER NOT NULL DEFAULT 0,
  install_detail TEXT, not_installed_reason TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS inst_visit_parts (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES inst_visits(id),
  device_id INTEGER REFERENCES inst_devices(id), job_line_id INTEGER, part TEXT NOT NULL, part_no TEXT NOT NULL DEFAULT '', qty REAL NOT NULL,
  unit TEXT NOT NULL, new_serial TEXT NOT NULL DEFAULT '', old_serial TEXT NOT NULL DEFAULT '', old_part TEXT NOT NULL DEFAULT '',
  covered TEXT NOT NULL DEFAULT 'warranty', part_warranty_months INTEGER, in_plan INTEGER NOT NULL DEFAULT 0,
  outside_reason TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS inst_visit_asks (visit_id INTEGER NOT NULL REFERENCES inst_visits(id), line_id INTEGER NOT NULL REFERENCES inst_job_lines(id),
  result TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', PRIMARY KEY(visit_id, line_id));

CREATE TABLE IF NOT EXISTS inst_visit_checks (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES inst_visits(id),
  device_id INTEGER REFERENCES inst_devices(id), need TEXT NOT NULL, result TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '', responsible TEXT NOT NULL DEFAULT 'site', request_id INTEGER);

CREATE TABLE IF NOT EXISTS inst_signoffs (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL UNIQUE REFERENCES inst_visits(id),
  statement_kind TEXT, statement_version INTEGER, statement TEXT NOT NULL DEFAULT '', signer_name TEXT NOT NULL DEFAULT '', signer_role TEXT NOT NULL DEFAULT '',
  signer_reason TEXT NOT NULL DEFAULT '', signer_note TEXT NOT NULL DEFAULT '', signature TEXT, summary TEXT NOT NULL, summary_hash TEXT NOT NULL,
  drift TEXT, checks TEXT, name_matches INTEGER, remark TEXT NOT NULL DEFAULT '', no_sign_reason TEXT NOT NULL DEFAULT '',
  no_sign_note TEXT NOT NULL DEFAULT '', signed_later INTEGER NOT NULL DEFAULT 0, covers TEXT, covered_by INTEGER REFERENCES inst_signoffs(id),
  site_confirm_user_id INTEGER REFERENCES users(id),
  phone_confirm_name TEXT NOT NULL DEFAULT '', phone_confirm_by INTEGER REFERENCES users(id), phone_confirm_at TEXT,
  collected_by INTEGER NOT NULL REFERENCES users(id), signed_at TEXT, client_signed_at TEXT, late INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS inst_photos (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id),
  project_id INTEGER REFERENCES projects(id), step TEXT NOT NULL, stored_name TEXT NOT NULL, thumb_name TEXT NOT NULL DEFAULT '',
  original_name TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL, size INTEGER NOT NULL, width INTEGER, height INTEGER,
  compressed INTEGER NOT NULL DEFAULT 1, source TEXT NOT NULL DEFAULT 'unknown', taken_at TEXT, exif_taken_at TEXT,
  sha256 TEXT NOT NULL DEFAULT '', outside_window INTEGER NOT NULL DEFAULT 0, received_late INTEGER NOT NULL DEFAULT 0,
  attached_type TEXT, attached_id INTEGER, uploaded_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, scan TEXT,
  deleted_by INTEGER REFERENCES users(id), deleted_at TEXT, delete_reason TEXT);
CREATE INDEX IF NOT EXISTS idx_inst_photos_att ON inst_photos(attached_type, attached_id);

CREATE TABLE IF NOT EXISTS inst_links (id INTEGER PRIMARY KEY, file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
  file_title TEXT NOT NULL DEFAULT '', entity_type TEXT NOT NULL, entity_id INTEGER NOT NULL, paper_type TEXT NOT NULL DEFAULT 'other',
  linked_by INTEGER REFERENCES users(id), linked_at TEXT NOT NULL, unlinked_by INTEGER REFERENCES users(id), unlinked_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_inst_links ON inst_links(file_id, entity_type, entity_id) WHERE unlinked_at IS NULL AND file_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inst_links_entity ON inst_links(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS inst_alerts (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id),
  due_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', outcome TEXT, outcome_note TEXT NOT NULL DEFAULT '', job_id INTEGER,
  handled_by INTEGER REFERENCES users(id), handled_at TEXT, final_reminded_at TEXT, silent INTEGER NOT NULL DEFAULT 0, import_id INTEGER,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inst_alert_items (id INTEGER PRIMARY KEY, alert_id INTEGER NOT NULL REFERENCES inst_alerts(id),
  device_id INTEGER NOT NULL REFERENCES inst_devices(id), warranty_id INTEGER REFERENCES inst_warranties(id), item_date TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_inst_alerts_open ON inst_alerts(status, kind);

CREATE TABLE IF NOT EXISTS inst_imports (id INTEGER PRIMARY KEY, file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL, file_sha256 TEXT NOT NULL, sheet TEXT, header_row INTEGER, mapping TEXT, options TEXT, clinic_decisions TEXT,
  status TEXT NOT NULL DEFAULT 'uploaded', preview_token TEXT, totals TEXT, created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
  mapped_by INTEGER REFERENCES users(id), mapped_at TEXT, checked_by INTEGER REFERENCES users(id), checked_at TEXT,
  imported_by INTEGER REFERENCES users(id), imported_at TEXT, undone_by INTEGER REFERENCES users(id), undone_at TEXT,
  undo_reason TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS inst_import_rows (import_id INTEGER NOT NULL REFERENCES inst_imports(id), row_no INTEGER NOT NULL,
  raw TEXT, parsed TEXT, result TEXT NOT NULL, messages TEXT, clinic_id INTEGER, device_id INTEGER, warranty_ids TEXT, filled TEXT,
  PRIMARY KEY(import_id, row_no));
CREATE TABLE IF NOT EXISTS inst_import_layouts (id INTEGER PRIMARY KEY, header_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  mapping TEXT NOT NULL, options TEXT, active INTEGER NOT NULL DEFAULT 1, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, used_at TEXT);
```

Site 1.3's `idem_keys` is reused as it is: its `entity_type` is free text.

### 4.4 Notes on the tables

- **`inst_clinics`.**
  - `kind`: `clinic`, `lab`, `hospital` or `other`.
  - `source`: `manual`, `call`, `project` or `import`.
  - `check_details=1` when the clinic was made from a call, a project or an import and its details still need checking.
  - `map_link` must be `http(s)://`, at most 500 characters, and opens with `rel="noopener"`.
  - Duplicate guard on create and import: the same `nameKey(name)`, the same phone digits (after `westernDigits`), or
    the same `nameKey(doctor)` + city gives 409 `{possible:[{id, name, doctor, phone}]}` "Possible same clinic: C-7 …".
    The client then offers **Use this one** or **It is a different clinic** (sent back as `force:true`, and logged).
  - `merged_into` + `active=0` on the old row when two clinics are merged.
- **`inst_clinic_events`** is each clinic's own history.
  - `action`: `added`, `edited`, `merged_in`, `merged_away`, `voided`, `linked_project`, `link_changed`, `devices_listed`.
  - `detail` is JSON of the changed fields, old → new. Every `PATCH /api/inst/clinics/:id` writes one row, so a changed
    doctor or phone always keeps its old value. A merge writes `merged_away` on the old clinic and `merged_in` on the
    kept one, each naming the other in `other_clinic_id`.
- **`inst_project_links`** replaces any new column on `projects` or `levels`.
  - **When a row is made.** One row is inserted (`INSERT OR IGNORE`, `armed_at=now()`) when a project is created in a
    department listed in `inst_visit_departments` and is not a lab job. The same insert also runs on every start for live
    projects (so projects made during a rollback are caught), and when that setting changes. For a project created after
    `inst_first_start` but while 1.5 ran (a rollback), `armed_at` is the project's own `created_at` (4.7 step 5).
  - **Other departments.** Oversight can add a row for a project of any other department, such as Installation's own
    device jobs.
  - **Clinic.** When Roots inserts a row, it also creates the clinic from the project's name and doctor
    (`source='project'`, `check_details=1`) and fills `clinic_id`, unless the duplicate guard finds a possible match;
    then `clinic_id` stays NULL and the board shows "Link Nile Dental Center to a clinic" for oversight.
  - **Device prompt.** When `clinic_id` is first set on a fit-out project, Roots sends the engineers a normal "List the
    devices for <project>" and fills `devices_prompted_at`, so it is sent once.
  - **Per-project choices.** `visitN_level_id` is the coordinator's per-project choice, allowed only while visit n shows
    "No stage matched" (14.6.11). `visitN_skip` holds the "Not needed" reason. `visits='off'` needs `visits_off_reason`.
    Every change writes a `log()` row with old → new and a `link_changed` clinic event, and notifies the other oversight
    person (normal).
  - **Lab jobs.** For a lab job `visits` is forced to `off`.
- **`inst_shared_files`** holds the "Shared with Installation" ticks on project papers (3.2, Q10). One live row per file.
  Unsharing sets `unshared_by` and `unshared_at`; the row stays. `file_title` keeps the name if the file is later
  deleted by its owner (the owner's delete is not blocked; the share simply ends).
- **`inst_categories`** is seeded once (flag `inst_categories_v1`) with the categories in 4.5 and switched off, never
  deleted, from Setup.
- **`inst_devices`.**
  - `serial_key` is the serial after `westernDigits`, upper-cased, with spaces, dashes and dots removed. It is used for
    duplicate checks together with `nameKey(brand)`. A serial already in the register gives 409 `{duplicate_id}` "This
    serial is already D-1043 at Nile Dental Center." The engineer can still save with `possible_duplicate:true` and a
    reason; Roots stores `possible_dup_of` and `possible_dup_reason`, and the board lists it under **Possible
    duplicates** for oversight to merge or void (clearing `possible_dup_of` when they decide "not a duplicate").
  - `updated_at` is required so edits can send `base_updated_at`. A stale edit gets 409 "This device changed; reload."
  - `status` is one of `planned`, `delivered`, `in_use`, `out_of_service`, `at_agent`, `removed`, `replaced`.
  - `expected_delivery_date` and `expected_install_date` are for planned devices; they may be in the future. The "By
    project" tab and the print view show expected against actual. `expected_alerted_for` holds the key
    `<expected_delivery_date>|<expected_install_date>` already reported under **Expected dates passed** (7.6), so each
    passed date is reported once and a changed date re-arms it.
  - `verified_how`: `visit` (checked during a visit at this clinic; `verified_visit_id` set) or `nameplate` (a camera
    photo of the nameplate taken that day). A check without either writes a `checked_no_visit` event only and leaves the
    device unverified (14.6.12).
- **`inst_warranties`.**
  - `kind`: `manufacturer`, `mkroots`, `contract`, `extended` or `part`.
  - `basis`: `install`, `handover`, `invoice`, `delivery`, `activation` or `manual`.
  - `scope`: `parts_labour`, `parts_only`, `labour_only` or `unknown`.
  - `status`: `active` or `void` (with `voided_by`, `voided_at`, `void_reason`).
  - `end_date` and the basis recompute follow 7.1. `alerted_for` = the `end_date` already alerted, so a new end date
    re-arms the alert.
  - Every change to `kind`, `scope`, `agent_only`, `start_date`, `months`, `end_date`, `basis` or `status` writes a
    `warranty_changed` device event with old → new. These events feed the board's **Recent warranty and service
    changes** and the approval card's "Warranty edited" tick (14.6.5).
- **`inst_device_events`** is each device's timeline.
  - `action`: `added`, `imported`, `planned`, `delivered`, `installed`, `warranty_added`, `warranty_changed`,
    `warranty_started`, `warranty_void`, `serviced`, `repaired`, `checked`, `checked_no_visit`, `site_checked`,
    `not_installed`, `part_replaced`, `moved`, `status`, `replaced`, `verified`, `edited`, `service_changed`, `merged`,
    `voided`, `alert`, `note`. `site_checked` is a check site visit's line for a device ("Site points checked: 5 OK, 1
    to fix"); it never changes the device's service dates, status or verification.
  - `source`: `manual`, `import`, `import_undo`, `visit` or `system`.
  - `detail` is JSON of the changed fields, old → new.
  - `event_date` is the real-world day; `created_at` is when Roots recorded it.
  - It is kept apart from the activity log so that one import does not flood Overview → Activity. Jobs, plans, visits,
    imports and settings still write ordinary `log()` rows.
- **`inst_jobs`.**
  - `kind`: `repair`, `service`, `install`, `site_visit`, `warranty_check` or `other`.
  - `origin`: `call`, `engineer`, `service_due`, `warranty_alert`, `site_visit`, `snag`, `follow_up`, `project` (made by
    **Plan installation**) or `manual`.
  - `status`: see 14.6.1. `closed_unsigned` ("Closed — not signed") is final and keeps `unsigned_reason` (`refused`,
    `unreachable`, `not_on_site`, `disputed` or `other`), `close_note`, `closed_by` and `closed_at`.
  - `site_mode` (site visits only): `check` or `install`, copied from `inst_visit_stages` when Roots creates the job, or
    chosen when oversight plans one by hand. It never changes afterwards.
  - `due_by` is the day the work should be done by, with `due_reason`: `visit1` (site visit 1, 6.11) or `warranty_end`
    (a check booked from a warranty alert, 7.3). The plan's "Clinic fully working by" is pre-filled from it.
  - `urgency` ∈ {1, 3, 5}, shown as "Can wait", "Partly working" and "Clinic stopped".
  - `created_by` is NULL when Roots made the job.
  - `status_at` is when the current status began; it is the 12-hour clock.
  - `remind_key` = `<status>|<status_at>|<current_plan_id>`, so each waiting period is reminded once.
  - `approved_plan_id` is the plan that counts. A later version waiting for approval never replaces it until approved.
  - `sender_note` is what the decliner or canceller wrote for the caller ("What to tell the doctor").
  - The partial unique index `ux_inst_site_visit` means a project can never have two live "visit 1" jobs. A cancelled
    or declined one leaves the index, so the coordinator can create it again by hand. The automatic trigger never
    re-creates a visit that was cancelled or declined (14.6.11).
- **`inst_job_devices`.** Devices are added or removed (`removed_at`, never deleted) only while the job is `new`,
  `with_coordinator`, `checking` or `returned`. Afterwards a device change is a new plan version, because the plan's
  `devices_snapshot` must match (14.6.5). One exception: an install visit reported with outcome `installed` releases
  each device it marked `not_installed` (`removed_at`, `removed_by` = the reporter, `note` "Not installed on visit n:
  <reason>", and a job event), so the device can go on a later installation job (6.12).
- **A device is "on an open install job"** when it has a live `inst_job_devices` row on a job of kind `install`, or of
  kind `site_visit` with `site_mode='install'`, whose status is not `done`, `closed_unsigned`, `declined` or
  `cancelled`. Such a device is never put on a second one (**Plan installation** and the site-visit trigger leave it
  out), and **Expected dates passed** leaves it out.
- **`inst_job_lines`** holds four kinds of lines, so everything a job needs is in one list. It is the **live** list:
  the doctor's requests as they arrive, and the tool, part and paper lines **of the approved plan only**.
  - **Plan versions never write here until approved.** A version's tools, parts, papers and answers live only in its
    own `lines_snapshot` and `asks_snapshot` while it waits. Approving it (first plan or change) applies them inside
    the approval transaction: new lines are inserted with `plan_id` = that version; lines it dropped get
    `state='not_needed'` with "Removed by version n"; changed quantities and sources are updated; `plan_answer` and
    `plan_note` on each `ask` line take that version's answers. Returning, declining, withdrawing or superseding a
    version writes nothing here (14.6.5).
  - `ask`: the doctor's own words. `plan_answer` is `will_do`, `cannot` or `later`, with `plan_note`, both from the
    approved plan. `added_how` is `intake`, `check` (added by the checking engineer from the check call), `later` (added
    by oversight or the sender before approval), `after_approval` or `on_site` (added in a visit report, with
    `added_visit_id`). Visit results are per visit, in `inst_visit_asks`.
  - `tool`: `state` is `needed` or `packed`.
  - `part`: `source` is `stock`, `to_order`, `agent` or `clinic`. `state` is `needed`, `to_order`, `ordered`, `in_hand`,
    `unavailable`, `used` or `not_needed`. `request_id` is the ordinary Roots request that ordered it.
  - `paper`: `source` is `have` or `office`. `state` is `have`, `to_prepare` or `ready`. `link_id` points to an
    `inst_links` row.
  - Every change of `state` writes a job event (`line_state`, old → new, with the note).

  Units come from Site 1.3's `UNITS`. Quantities are `> 0`, `≤ 1e7`, with at most 3 decimals.
- **`inst_plans`** are immutable once sent; a change makes version n+1.
  - `outcome`: `fully_working`, `temporary`, `assessment`, `to_agent`, `installed`, `checked` or `other`. A site visit's
    plan allows only `checked` (check mode) or `installed` (install mode); an install job's only `installed`.
  - `cover`: `agent_warranty_agent`, `agent_warranty_us`, `mkroots_warranty`, `contract`, `chargeable`, `goodwill` or
    `unknown`.
  - `visits_needed` is 1–5.
  - `devices_snapshot`, `lines_snapshot` and `asks_snapshot` freeze what was asked for. Each snapshot line carries the
    `line_id` of the live line it continues, or none for a new line, so approval can apply it (4.4 `inst_job_lines`).
    `warranty_snapshot` is the server's own reading of each device's warranty state at send time (7.2), including
    "(from import, not checked)".
  - `status`: `sent`, `approved`, `returned`, `declined`, `withdrawn` or `superseded`.
  - `approval_mode`: `decided` (a person decided) or `not_needed` (a site visit with "Site visits need approval" off;
    `decided_by` NULL, `decision_note` "No approval needed (Setup, set by <who> on <date>)").
- **`inst_job_msgs`** is the question-and-answer thread. `kind` is `question`, `answer` or `note`. `audience` is
  `internal` (Installation and oversight only) or `sender` (also the department that sent the call). Reception reads and
  writes only `sender` messages. "Question waiting" is worked out from the thread (the last question with no later
  answer), not stored.
- **`inst_visits`.**
  - `status`: `booked`, `on_site`, `done`, `could_not`, `cancelled` or `needs_decision`.
  - `plan_id` is the approved plan the visit was booked under.
  - `visit_day` is the real-world day of the visit (14.6.7); `visit_day_flag=1` when the phone's day was outside the
    allowed window and the server's day was used.
  - `decision_reason` (for `needs_decision`): `late` (the job was finished or cancelled meanwhile), `conflict`,
    `not_booked`, `left_installation`, `summary_mismatch` or `signer_is_user`.
  - `outcome`: `fixed`, `temporary`, `waiting_parts`, `to_agent`, `not_fixed`, `checked_ok`, `installed`,
    `points_to_fix` or `more_work`. Which are allowed depends on the job: a **check** site visit only `checked_ok` or
    `points_to_fix` (worked out from its checklist); an **install** job or install site visit only `installed`,
    `waiting_parts` or `more_work`; every other job any of the rest (`fixed`, `temporary`, `waiting_parts`, `to_agent`,
    `not_fixed`, `more_work`). Anything else is 400.
  - **Counting visits.** Only visits that end `done` use up one of the plan's `visits_needed`. A `could_not` or
    `cancelled` visit, or a `needs_decision` visit that oversight keeps cancelled, does not; nor does it need a
    sign-off.
  - `tests` holds comma codes: `works_normally`, `leak_test`, `electrical_safety`, `steriliser_cycle`,
    `xray_test_exposure`, `calibration`.
- **`inst_visit_people.role`** is `booked` or `went`.
- **`inst_visit_devices.result`** is `working`, `fixed`, `temporary`, `not_fixed`, `installed`, `not_installed`,
  `checked_ok`, `needs_fix` or `removed`. A check site visit writes **no** rows here (its results are in
  `inst_visit_checks`). An install job or install site visit writes one row per job device, `installed` (with
  `install_detail`, JSON of the nameplate photo id, serial as read, firmware, power protection, earthing and water
  source) or `not_installed` (with `not_installed_reason`: `not_delivered`, `site_not_ready`, `doctor_asked` or
  `other`, and a note). An `installed` row whose device has an interval also carries `next_service_date`. Repairs,
  services, warranty checks and other jobs use the remaining results. `client_key` is the phone's key for a device added on site ("new-1"), kept so the signed
  summary can be matched. `device_id` keeps the device as it was at the visit; a later merge never rewrites it (reads
  follow `merged_into`).
- **`inst_visit_parts`.**
  - `old_part`: `returned_to_agent`, `with_engineer`, `left_at_clinic` or `scrapped`.
  - `covered`: `warranty`, `contract`, `charged` or `goodwill`.
  - `in_plan=1` when the line was picked from the approved plan's parts (`job_line_id` set). Otherwise `outside_reason`
    is required (1–300 characters).
  - `part_warranty_months` creates a `part` warranty on the device.
- **`inst_visit_asks`** holds each visit's result for each request: `done`, `partly`, `not_done` or `later`, with a note.
  A request answered Done in an earlier visit is not asked again.
- **`inst_visit_checks`** is the site-visit checklist.
  - `need` is one of the site-needs codes in 4.5, or `other`.
  - `result`: `ok`, `needs_fix` or `not_applicable`.
  - `responsible`: `site`, `clinic`, `installation` or `other`.
  - `request_id` is the ordinary Roots request the point was sent in.
- **`inst_signoffs`.** There is one row per visit.
  - It holds either a signature (`signature`, a PNG data URL that passes `validSig` + `typedSigOk`) or a
    `no_sign_reason` (`doctor_absent`, `refused` or `other`).
  - `summary` is the summary exactly as the phone showed it to the signer; `summary_hash` is its sha256, computed on the
    server. `drift` lists display values that differ from the register when the report arrived (14.6.8).
  - `statement_kind`: `visit` (repairs, services, warranty checks and other jobs), `site` (a check site visit) or
    `handover` (an installation job or an install site visit).
  - `signer_role`: `doctor`, `nurse_assistant`, `clinic_manager`, `clinic_rep`, `site_engineer` or `other`. Which of
    them are allowed is the setting `inst_signer_roles` (4.6); until you answer Q6 it holds `doctor` only. Any role
    other than `doctor` needs `signer_reason`.
  - `checks` lists why the board shows it under **Sign-offs to check** (14.6.8).
  - `signed_later=1` for a signature collected with **Sign later**; `no_sign_reason` is kept.
  - `covers` is the JSON list of earlier visits of the same job, then unsigned, that this signature also confirms
    (their summaries were shown on the hand-over screen). Each covered visit's row keeps its `no_sign_reason` and
    gets `covered_by` = this row's id.
  - **A visit counts as signed** when its row holds a valid signature, or `covered_by` is set, or (only with
    `site_engineer` allowed) `site_confirm_user_id` is set, or (only with `inst_phone_confirm=1`) `phone_confirm_at`
    is set. A job is `done` only when every `done` visit counts as signed.
- **`inst_photos`** has the same columns and rules as Site 1.3's `site_photos`, plus `clinic_id NOT NULL`, a nullable
  `project_id`, `step`, `source`, `exif_taken_at`, `sha256`, `outside_window` and `received_late`.
  - It is a separate table because `site_photos.project_id` is NOT NULL and old clinics have no project.
  - The code is shared: the 1.3 upload, thumbnail, scan and delete handlers take the table and the access check as
    parameters (11.3).
  - `step`: `before`, `after`, `check`, `nameplate`, `intake` or `note`.
  - `source`: `camera` or `gallery` (which input the phone used), else `unknown`.
  - `attached_type`: `visit`, `check`, `device`, `job`, `job_event` or `msg`.
- **`inst_links`** attaches papers to Installation records.
  - `entity_type`: `clinic`, `device`, `job`, `visit` or `import`.
  - `paper_type`: `warranty_card`, `invoice`, `delivery_note`, `manual`, `install_report`, `xray_licence`, `qa_report`,
    `quote`, `service_report`, `spreadsheet`, `whatsapp_media` or `other`.
  - `file_title` keeps the name when a file is later deleted (the row then reads "Warranty card (removed)").
  - Unlinking sets `unlinked_by` and `unlinked_at`; the row stays.
- **`inst_alerts`** holds one grouped alert per clinic, kind and morning.
  - `kind`: `warranty_end` or `service_due`.
  - `status`: `open`, `handled` or `auto_closed`.
  - `outcome`: `check_booked`, `job_made`, `reviewed`, `already_done`, `skipped` or `auto_closed`.
  - `silent=1` for alerts pre-made by an import (8.5).
  - Notifications use the entity `['inst_alert', id]`, so handling one episode never clears another.
- **`inst_imports`.** `status` is `needs_confirm` (an Arabic Windows CSV waiting for "Does the Arabic read
  correctly?", 14.8), `uploaded`, `mapped`, `checked`, `imported`, `undone`, `refused` (the answer was No) or
  `abandoned`. `mapped_by` and
  `checked_by` record who last changed the mapping or ran the check. A `PATCH` after a check puts the status back to
  `mapped` and clears `preview_token`.
  - `inst_import_rows.result` is `new`, `match`, `duplicate_in_file`, `error` or `skipped`.
  - `inst_import_rows.filled` is JSON `{field: {old, new}}` for every empty field an import filled on a matched device,
    so an undo can put it back only if it still holds the imported value (8.6).

### 4.5 Constants

- **Device categories** (`inst_categories` seed). Each line gives the key and label, the default service interval, the
  default site needs and any counter:
  - `chair_unit` Dental chair unit — 6 months; power, water, drain, air, suction, data, floor box.
  - `handpiece` Handpiece or motor — none (checked with the chair).
  - `compressor` Compressor — 6 months; power, ventilation, drain; counter: hours.
  - `suction` Suction unit — 6 months; power, suction, drain.
  - `amalgam_separator` Amalgam separator — none (replaced on its alarm).
  - `autoclave` Autoclave — 12 months; power, water, drain; counter: cycles.
  - `water_treatment` Water treatment (distiller, RO) — 6 months.
  - `steri_support` Ultrasonic cleaner, washer, sealer, handpiece care — 12 months.
  - `xray_intraoral` Intraoral X-ray — 12 months; power, wall fixing, shielding; X-ray.
  - `opg` Panoramic (OPG) — 12 months; power, data, shielding, wall/floor fixing; X-ray; counter: exposures.
  - `ceph` Cephalometric — 12 months; as OPG; X-ray.
  - `cbct` CBCT — 12 months; as OPG; X-ray.
  - `sensor` Sensor or PSP scanner — 12 months.
  - `intraoral_scanner` Intraoral scanner — 12 months; data.
  - `cad_cam` Milling unit, lab scanner, 3D printer — 12 months; power, data.
  - `motor` Endo, implant or surgical motor — 12 months.
  - `curing_light` Curing light, scaler, small device — none.
  - `microscope` Microscope or laser — 12 months.
  - `power_protection` Stabiliser or UPS — 12 months; power.
  - `it_imaging` Imaging PC, server or switch — none; data.
  - `emergency` Oxygen, AED, emergency suction — 12 months.
  - `other` Other — none.
- **Site-needs codes**: `power`, `circuit`, `earthing`, `water`, `drain`, `air`, `suction`, `data`, `floor_box`,
  `wall_fixing`, `shielding`, `ventilation`.
- **Rooms** (suggestions; free text up to 60 characters is allowed): Operatory 1–12, X-ray room, Sterilisation,
  Plant room, Lab, Reception, Office, Other.
- **Signer roles** (`INST_SIGNER_ROLES`): `doctor` (always allowed). All the others are **off until you say yes**
  (Q6), each with a reason when used: `nurse_assistant`, `clinic_manager`, `clinic_rep` (site visits only),
  `site_engineer` (check site visits only, own Roots account) and `other`.
- **Sign-off statements** (`INST_SIGNOFF_STATEMENTS`) form a versioned list, newest first, sent in the offline pack. The
  server accepts **any** listed version of the right kind, so a phone with an older cached app never loses a doctor's
  signature. Text that is not in the list answers 400. Version 1:
  - `visit`: "I confirm that the work described above was carried out at my clinic today." / "أؤكد أن العمل الموضح أعلاه قد تم تنفيذه في عيادتي اليوم."
  - `site`: "I confirm that the checks described above were carried out at this site today." / "أؤكد أن الفحوصات الموضحة أعلاه قد تمت في هذا الموقع اليوم."
  - `handover`: "I confirm that the devices listed above as installed were installed and handed over to my clinic today." / "أؤكد أن الأجهزة المذكورة أعلاه على أنها مركبة قد تم تركيبها وتسليمها لعيادتي اليوم."

  When the signature also covers earlier unsigned visits of the job, the statement is followed by "This also confirms
  visit 1 of 12/10/2026 shown above." / "ويشمل هذا التأكيد أيضاً الزيارة 1 بتاريخ 12/10/2026 الموضحة أعلاه." (one
  line per covered visit, part of the same listed version).

### 4.6 Settings

Settings are stored with `putSet` under the keys below. They are read and written **only** through
`GET/PUT /api/inst/settings`, never through `PATCH /api/settings`, because that route cuts every value to 500
characters (`server.js:2094`) and would corrupt the JSON. They are **not** added to `SETTING_KEYS`.
- `PUT` is open to oversight (the coordinator and the CEO). `inst_signer_roles`, `inst_phone_confirm` and
  `inst_close_unsigned_by` can be changed by the CEO only.
- Every key is validated on its own; a bad value is 400 and nothing is saved.
- Every changed key writes a `log()` row with the old and the new value, and the **other** oversight person gets a normal
  notification ("Mohamed changed Setup → Installation: warranty alert days 30 → 45").

| Key | Values | Default |
|---|---|---|
| `inst_visit_stages` | JSON up to 8000 characters: `{"1":{"label":"…","mode":"check","items":[{"id":12,"name":"MEP rough-in"}],"names":["…"],"none":[3]},"2":{…}}`. Labels are 0–80 characters. `mode` is `check` or `install` (pre-selected `check` for visit 1 and `install` for visit 2; whoever saves confirms). Item ids must be live `stage_template_items` ids when saved; each item also stores its name (14.6.11). `none` lists template ids ticked **No visit n for this template** (Q1). Each visit has up to 10 extra names of 1–120 characters. The same item or `nameKey` may not appear in both visits | empty = **Not chosen yet** |
| `inst_visit_stages_set_at` | Written by the server whenever `inst_visit_stages` changes | — |
| `inst_visit_departments` | Department ids | the `site` department |
| `inst_visit_needs_approval` | 0 or 1 | 1 |
| `inst_coming_up_pct` | 50–99 | 80 |
| `inst_visit1_by_days` | 1–10 working days after visit 1's stage reached 100% (the job's **Visit by**) | 3 |
| `inst_visit1_early` | 0 or 1 (1 = create visit 1's job at the "Coming up" point, Q14 c) | **0** until you answer Q14 |
| `inst_warranty_alert_days` | 7–120 (your rule is 30) | 30 |
| `inst_warranty_final_days` | 0–30 (0 = off) | 7 |
| `inst_mkroots_warranty_months` | 0–60 (0 = no suggestion) | **0** until you answer Q4 |
| `inst_service_lead_days` | 0–60 | 14 |
| `inst_service_auto_jobs` | 0 or 1 | **0** until you answer Q9 |
| `inst_engineer_new_jobs` | 0 or 1 (1 = an engineer's own call becomes a job he is checking; 0 = it is passed to the coordinator) | **0** until you answer Q11 |
| `inst_signer_roles` | JSON list from `INST_SIGNER_ROLES` (`doctor` always included). CEO only | `["doctor"]` until you answer Q6 |
| `inst_phone_confirm` | 0 or 1 (1 = the coordinator may record "Confirmed by phone with Dr …" for an unsigned visit, Q6 f). CEO only | **0** until you answer Q6 |
| `inst_close_unsigned_by` | `oversight` (the coordinator or the CEO) or `ceo` (the CEO only), for **Closed — not signed** (Q13). CEO only | `oversight` |
| `inst_stopped_reminder_hours` | 1–12 | 2 |
| `inst_morning_time` | `HH:MM` | 07:00 |
| `inst_quiet_from`, `inst_quiet_to` | `HH:MM` each. Timed reminders and morning alerts that fall due in between, or on a day that is not a working day, wait for the next working morning (7.6). Working days are Site's `site_work_days` (Site spec) | 20:00 and 08:00 |
| `inst_photo_min_before`, `inst_photo_min_after` | 1–3 and 1–3. Skipping before photos needs a reason; after photos cannot be skipped | 1 and 1 |
| `inst_order_department` | A department id with Requests | the `reception` department |
| `inst_first_start` | Written once by the server at the first 1.6 start | — |

### 4.7 Migrations and seeds (all at start-up, idempotent)

1. The tables of 4.3, in dependency order.
2. **Tools.** Once only (flag `inst_module_v1`): `inst_jobs` and `inst_register` are added to `installation` with the
   additive `addMod`. `inst_intake` (Service calls) is registered but switched on for **no** department, until you
   answer Q12; then the coordinator switches it on in Setup → Departments & tools. Nothing is removed.
3. **Categories.** Once only (flag `inst_categories_v1`): the categories of 4.5.
4. **Email type.** Once only (flag `inst_email_v1`): if `email_types` is stored and lacks `service`, append it. The
   default when nothing is stored becomes `requests,problems,submissions,site_digest,service` in both places that hold it
   (`server.js:1923` and `2079`), and the Setup → Email save list (`setup.js:215`) gains `site_digest` and `service`
   (11.3).
5. **Every start:**
   - Write `inst_first_start` if it is missing.
   - `INSERT OR IGNORE` into `inst_project_links` for live, non-lab projects of the visit departments. For a project
     whose `created_at` is after `inst_first_start` (so it was created during a rollback to 1.5), `armed_at` is the
     project's `created_at`, so the safety net still covers it; otherwise `armed_at=now()`.
   - Fill `inst_warranties.end_date` where it is NULL and both `start_date` and `months` are known.
   - Fill `inst_devices.next_service_date` where it is NULL and `service_months` and a last service, handover or install
     date are known.
6. **Rollback catches.**
   - **Tools.** If `inst_module_v1` is set but no active department has `inst_jobs`, a 1.5 Setup save has dropped the
     tools (4.9). Roots writes `inst_tools_off_since` and tells the coordinator once (normal notification, link
     `#/setup`). Setup → Departments & tools and the board show "Installation tools are switched off for every
     department — switch them back on?". The button calls `POST /api/inst/restore-tools` (oversight), which re-runs
     step 2.
   - **Email.** If `inst_email_v1` is set and the stored `email_types` lacks `service` (a 1.5 Setup → Email save dropped
     it), the board and Setup → Email show "Service & warranty emails are switched off — switch them back on?", with a
     button that appends it (`POST /api/inst/restore-email`, oversight). The coordinator is told once.
7. **Demo seed.** Under its own guard (`inst_demo_v1`, `--demo` only); see T3.

### 4.8 Routes

All bodies are JSON except photo, file and import uploads. The markers mean:
- **Idem**: the route honours `Idempotency-Key` through Site 1.3's `idem()`, which runs the route inside `tx()`.
  Notifications in Idem routes use `deferEmail`, and the email goes after COMMIT (11.3, `idem` change).
- **Over**: coordinator or CEO.
- **Eng**: an active user of the Installation department **who has the tool named for that route group** (14.3).
  Register routes check `inst_register`; job, visit and site-visit routes check `inst_jobs`.
- **Rec**: an active user whose department has `inst_intake`, for calls sent by that department only.
- **Coord**: coordinator only.

**Register** [inst_register]

| Route | Who | Notes |
|---|---|---|
| `GET /api/inst/search?q=` | Eng, Over | Clinics (name, doctor, phone digits ≥ 6), devices (serial, D-number, model), jobs (J-number). `westernDigits` first. At most 30 |
| `GET /api/inst/lookup?q=` / `?clinic=ID` | Rec, Eng, Over | The Reception summary view of 3.3. `q` needs ≥ 3 letters or ≥ 6 digits; at most 10 clinics. `?clinic=ID` only for an id this user's lookup returned in the last 30 minutes, or the clinic of a call its department sent; otherwise 404. 60 calls per minute per user (429) |
| `GET /api/inst/clinics?q=&area=&filter=&page=` | Eng, Over | 50 per page, with counts: devices, warranties ending, service due, open jobs, not checked on site, warranties with no start date. `filter` is `check`, `unverified`, `imported`, `warranty`, `service`, `no_start` or `voided` (`voided` for Over only) |
| `GET /api/inst/clinics/:id` | Eng, Over | Clinic; devices as a tree by room; jobs; linked projects (summary view); papers; timeline (paged, device and clinic events) |
| `POST /api/inst/clinics` | Eng, Over; Rec with name, doctor, phone and area only (`check_details=1`, `source='call'`) | Name 1–200 characters. Duplicate guard of 4.4. Writes the `added` clinic event |
| `PATCH /api/inst/clinics/:id` | Eng, Over | `base_updated_at` (409 when stale). Writes one `edited` clinic event with old → new |
| `POST /api/inst/clinics/:id/merge` | Over | `{into_id, reason}`. Devices, open jobs and project links move. Signed visit rows are never rewritten. The old clinic gets `merged_into` and `active=0`; `merged_away` and `merged_in` clinic events are written |
| `POST /api/inst/clinics/:id/void` | Over | `{reason}`. 409 while it has a live device or an open job. Writes the `voided` clinic event |
| `PUT /api/inst/projects/:id/link` | Over | `{clinic_id?, visits, visits_off_reason?, visit1_level_id?, visit2_level_id?}`. Level ids must belong to the project and are accepted only while that visit shows "No stage matched" (409 otherwise). `visits='off'` needs a reason. Uses `liveProject()`. Logs old → new and notifies the other oversight person (4.4) |
| `GET /api/inst/projects/:id` | `canSeeInstProject` | The summary view of 3.3 only, with the list of shared papers |
| `POST /api/inst/projects/:id/share` | Over; or an active user of the project's department who passes `fileAccess` for the file | `{file_id, shared}`. The file must be a paper (`kind='paper'`) of that project. Writes or ends the `inst_shared_files` row and a `log()` row. On the first share of a project, the engineers get a normal "Papers shared for <project>" |
| `GET /api/inst/print?clinic=ID` · `?project=ID` | Eng, Over (`canSeeInstProject` for a project) | The Installation file of 5.21; a project's header is the summary view |
| `GET /api/inst/papers?entity=&id=&page=` | Eng, Over | Installation papers (files with a live `inst_links` row), 50 per page; the "Clinic & device papers" list (5.22) |
| `GET /api/inst/devices/:id` | Eng, Over | Device, warranties, timeline (paged), photos, papers, jobs, sub-devices |
| `POST /api/inst/devices` | Eng, Over. **Idem** | `validateDevice()` (8.7), with `warranties[]` inline, `photo_ids` (nameplate, 0–2), `expected_delivery_date`, `expected_install_date` and `client_created_at`. `project_id` follows 4.1. Writes the `added` event |
| `PATCH /api/inst/devices/:id` | Eng, Over | `base_updated_at`. One `edited` event per save, with the changed fields. Warranty basis dates are recomputed (7.1). Setting `service_months` to none needs `reason` (`service_changed` event; listed on the board). A `next_service_date` later than today + 2 × the interval needs `reason` and is listed on the board |
| `POST /api/inst/devices/:id/verify` | Eng, Over. **Idem** | `{visit_id?, note, photo_ids 0–2}`. Verifies only with a `visit_id` of a visit at this device's clinic that the caller is booked on or went to and that is `on_site` or was reported today, or with a nameplate photo whose `source` is `camera` and that was uploaded today. Sets `verified_by`, `verified_at`, `verified_how`, `verified_visit_id`. Otherwise writes `checked_no_visit` and the device stays unverified |
| `POST /api/inst/devices/:id/status` | Eng, Over | `{status, reason}`; `replaced_by_id` for `replaced`. `removed` and `replaced` stop alerts and are listed on the board's recent changes |
| `POST /api/inst/devices/:id/move` | Eng, Over | `{to_clinic_id, room, reason}`. Writes a `moved` event with both clinics. X-ray categories return the warning text of 6.12 |
| `POST /api/inst/devices/:id/notes` | Eng, Over. **Idem** | `{note 1–2000, photo_ids 0–4}` |
| `POST /api/inst/devices/:id/void` | Over | `{reason}`. 409 while an open job includes it |
| `POST /api/inst/devices/:id/merge` | Over | `{into_id, reason}`. For duplicates. Warranties, open jobs and future alerts move; signed visit rows keep their device id and are read through `merged_into` |
| `POST /api/inst/devices/:id/warranties` · `PATCH /api/inst/warranties/:id` | Eng, Over | `validateWarranty()` (7.1). `PATCH` needs `base_updated_at`. Each change writes `warranty_changed` with old → new; it appears on the board's "Recent warranty and service changes" (30 days) and on the next approval card |
| `POST /api/inst/warranties/:id/void` | Over | `{reason}`. Sets `status='void'`, `voided_by`, `voided_at` |
| `POST /api/inst/files?entity=&id=&paper_type=` | Eng and Over: kind `paper` in `instHomeId()`, `project_id` NULL. Rec for a job its department sent: kind `submission` in its own department | Raw body. Reuses `checkFileUpload` (size, type) and `saveUpload`. Inserts the files row and the `inst_links` row in one `tx()`, without the "paper uploaded" broadcast (the timeline shows it) |
| `POST /api/inst/links` | The uploader of an unattached file, Over | `{file_id, entity_type, entity_id, paper_type}`. For big files sent in pieces. A7: the caller's own upload, `project_id` NULL, not a submission's or a request's done file, not already linked |
| `POST /api/inst/links/:id/unlink` | Eng (not for a reported visit or an imported file), Over | Sets `unlinked_at`; the row stays |

**Jobs** [inst_jobs], **calls** [inst_intake]

| Route | Who | Notes |
|---|---|---|
| `GET /api/inst/home` | Eng | The Jobs screen sections (5.1). Also feeds the Installation renderer (14.5) |
| `GET /api/inst/board` | Over | The top numbers, Needs you lists, open jobs and the next 7 days (5.16) |
| `GET /api/inst/jobs?status=&kind=&clinic=&mine=&page=` | Eng, Over | |
| `GET /api/inst/jobs/:id` | `canSeeJobFull` → full; `canSeeCall` → the 3.3 summary view | Includes `seen_by` through `withSeen`. The summary view never includes plans, prices, internal messages, decline reasons, papers or visit photos |
| `GET /api/inst/calls` | Rec | Its department's calls, as the summary view |
| `POST /api/inst/jobs` | Over, Rec, Eng. **Idem** | Body: `{kind, clinic_id, device_ids, asks:[text], details, caller_name, caller_phone, best_time, urgency, intake_note, log_id?, photo_ids, project_id?, snag_id?}`. `snag_id` (Eng, Over) is **Plan a visit for this snag** from Snags for us: origin `snag`, the clinic from the project's link (made from the project if missing), and the snag must be assigned to the Installation department. `asks` (1–10 lines, 1–500 characters each) is required for repair, service and install calls. `urgency` ∈ {1, 3, 5}. Devices must belong to the clinic; `project_id` follows 4.1. A sender from Reception sets `from_department_id`. **Created by an engineer** (origin `engineer`): with `inst_engineer_new_jobs=0` the job starts as `with_coordinator` and the coordinator gets an urgent "Call passed by Tarek"; with `1` it starts as `checking` taken by him, and the coordinator gets an urgent alert with **Cancel**. `kind='site_visit'` is refused here (it has its own route). Installing a project's planned devices uses `plan-installation` (below), not this route |
| `POST /api/inst/projects/:id/plan-installation` | Eng, Over. **Idem** | **Plan installation** (6.12). `{device_ids (1–60), asks?:[text] (0–10), details?, urgency?}`. `liveProject`; the project needs a link row with a clinic. Every device must be of this project, not voided, `planned` or `delivered`, and not on an open install job (4.4); otherwise 409 naming the device and its job. Creates a job: kind `install`, origin `project`, the project's clinic, title "Install — Nile Dental Center (3 devices)", urgency 1 unless given; no doctor's words needed. Made by an engineer: `checking`, taken by him, and the coordinator gets a normal note. Made by oversight: `new`, and every engineer gets a normal notification |
| `POST /api/inst/jobs/:id/release` | Over | `with_coordinator → new`, optionally with added asks and devices. Every engineer gets the new-job alert |
| `POST /api/inst/jobs/:id/take` | Eng, Over | Guarded `new → checking`. 409 "Already being checked by <name>." |
| `POST /api/inst/jobs/:id/take-over` | Eng, Over | `{note}`. Allowed on `returned`, or on `checking` when the checker is inactive. Records it |
| `POST /api/inst/jobs/:id/put-back` | The checker, Over | `{note}`. `checking → new` |
| `POST /api/inst/jobs/:id/messages` | Eng, Over, Rec. **Idem** | `{kind, body 1–2000, audience, photo_ids 0–4}`. Rec may only post and read `audience='sender'`. Eng and Over default to `internal`; a question to the caller is `sender` |
| `POST /api/inst/jobs/:id/asks` | Over, Rec, while the job is not `done`, `closed_unsigned`, `declined` or `cancelled`; the checker (`taken_by`) while the job is `checking` or `returned`. **Idem** | `{text 1–500}`. From the checker: `added_how='check'` ("added during the check"), nobody is told, and the plan must answer it. From others, before an approved plan exists: `added_how='later'`, the checker is told, and the next plan must answer it. After approval: `added_how='after_approval'`, and the engineers and the approver who decided are told (normal). Either way, every ask needs a visit result (14.6.7). On site, engineers add asks through the visit report |
| `POST /api/inst/jobs/:id/plans` | The checker; any engineer on `follow_up`, `approved` or `scheduled`; Over. **Idem** | Body: `{found, cause, fix, outcome, outcome_note, cover, price_note, price_agreed, no_visit, visit_date, time_from, time_to, duration_hours, visits_needed (1–5), fix_by, people, note_to_approver, device_ids, lines:[…], asks:[{id, plan_answer, plan_note}], base_plan_id}`. Every ask must be answered. Creates version n+1 and supersedes an older `sent` version. The first plan moves the job to `awaiting_approval`; a change to an approved plan leaves the job's status as it is (14.6.4). For a site visit with `inst_visit_needs_approval=0`, the plan is stored as approved with `approval_mode='not_needed'` (14.6.5) |
| `POST /api/inst/plans/:id/withdraw` | Author, while `sent` | The first plan: the job goes back to `checking`. A change: the version is withdrawn and the job keeps its approved plan |
| `POST /api/inst/plans/:id/decide` | `canDecidePlan` | Body: `{decision:'approve'\|'return'\|'decline', note, sender_note?, book?:{date, time_from, time_to, people, note}, warranty_changed_ack, warranty_edits_ack, agent_only_ack}`. `book` only for `role='admin'`. 409 `{code:'devices_changed'}` when the job's live devices differ from `devices_snapshot`. Details in 14.6.5 |
| `PATCH /api/inst/job-lines/:id` | Eng, Over | Logistics only: `state`, `supplier`, `expected_date`, `state_note`. `unavailable` needs a reason. A job event per state change. Anything that changes what was approved needs a new plan version (6.4) |
| `POST /api/inst/jobs/:id/order-request` | Eng, Over | `{line_ids}`. Sends one ordinary Roots request to `inst_order_department` through `sendRequest()` (11.3). Sets the lines to `to_order` with `request_id` |
| `POST /api/inst/jobs/:id/decline` | Over | `{reason, sender_note?}`. Only from `new` or `with_coordinator`, for "not our job". The caller sees only `sender_note` |
| `POST /api/inst/jobs/:id/cancel` | Over; Rec while `new` | `{reason, sender_note?}`. Booked visits that have not started are cancelled with it |
| `POST /api/inst/jobs/:id/close` | Over | `{note}`. `follow_up → done` ("No more visits needed"), only when every `done` visit of the job counts as signed (4.4); otherwise `follow_up → signoff_wait` |
| `POST /api/inst/jobs/:id/close-unsigned` | Over, or the CEO only when `inst_close_unsigned_by='ceo'` | `{reason: refused\|unreachable\|not_on_site\|disputed\|other, note 1–1000}`. Only from `signoff_wait`. → `closed_unsigned` (final), with `unsigned_reason`, `close_note`, `closed_by`, `closed_at`. Unsigned visits keep their "Sign-off missing" tag. Handover-based warranties of devices installed on the job stay **Start date missing** until someone fills the handover date. Clears the job's sign-off reminders (`inst_visit`). When the coordinator closes, the CEO gets a normal notification; when the CEO closes, the coordinator does; the sender gets the status word |
| `POST /api/inst/jobs/:id/again` | Eng, Over | "Same problem again": a new job with `follow_up_of`, the same clinic and devices, and an empty ask list to fill |

**Visits and sign-off** [inst_jobs]

| Route | Who | Notes |
|---|---|---|
| `GET /api/inst/visits?mine=1&from=&to=` | Eng, Over | |
| `POST /api/inst/jobs/:id/visits` | `canBook` | Book. `{date (today or later), time_from, time_to, people (1–6 active engineers), note}`. The job must be `approved`, or `follow_up` with an approved plan that has visits left. → `scheduled`. Stores `plan_id = approved_plan_id`. Visits left = `visits_needed` minus the `done` visits under that plan (4.4). Answers with warnings, never refusals: parts not in hand, an engineer already booked that day, a date after the job's `due_by`. When the CEO books, moves or cancels a visit (as a stand-in), the coordinator gets a normal notification |
| `PATCH /api/inst/visits/:id` | `canBook`, while `booked` | Move or re-assign: `{date, time_from, time_to, people, reason}`. `move_count+1` |
| `POST /api/inst/visits/:id/ask-move` | A booked engineer | `{reason, suggested_date}` |
| `POST /api/inst/visits/:id/cancel` | `canBook` | `{reason}`. Not for a visit that has started or been reported. The job goes back to `approved` |
| `POST /api/inst/visits/:id/start` | `canWorkVisit`. **Idem** | `{photo_ids (before), no_before_reason, client_created_at}`. `booked → on_site`. Records "went". Online, someone not booked gets 409 "You are not booked on this visit — ask the coordinator to add you"; an offline start from someone not booked is kept and the visit goes to `needs_decision` (`not_booked`) |
| `POST /api/inst/visits/:id/report` | `canWorkVisit`, or `canSendLateReport` (14.3). **Idem** | One item: devices (with display values; none for a check site visit), install details (install visits), parts, checks (site visits), asks (including asks added on site), tests, outcome, photos, the phone's summary, `covers` (earlier unsigned visits shown on the hand-over screen) and the sign-off or `no_sign_reason`, `client_visit_day`. Validation and effects depend on the job's kind and `site_mode` (14.6.7–14.6.8). On a `booked` visit it also counts as the start |
| `POST /api/inst/visits/:id/could-not` | `canWorkVisit`. **Idem** | `{reason: clinic_closed\|doctor_absent\|no_access\|parts_missing\|other, note, photo_ids 0–2}` |
| `POST /api/inst/visits/:id/signoff` | A person recorded as "went" on this visit, or Over; within 7 days of `visit_day`. **Idem** | **Sign later**: only when the visit's sign-off row holds a `no_sign_reason` and no `covered_by`. The summary is rebuilt from the stored report. Sets `signed_later=1`, keeps `no_sign_reason`, notifies the coordinator; the job moves `signoff_wait → done` when every `done` visit then counts as signed. After 7 days, an unsigned visit can still be covered by a later visit of the same job (`covers` in that report) |
| `POST /api/inst/visits/:id/site-confirm` | Only when `site_engineer` is in `inst_signer_roles`: an active user of the project's department, not in Installation and not the collector | Check site visits only. The site engineer confirms with their own Roots account (`typedName()`), on their own phone |
| `POST /api/inst/visits/:id/notes` | Eng, Over. **Idem** | Note after signature: `{note, photo_ids 0–4}` → a job event `note_after_signoff`; its photos show under the note |
| `POST /api/inst/visits/:id/decide` | Over | `{decision:'accept'\|'keep_cancelled', note}` for `needs_decision` |
| `POST /api/inst/visits/:id/phone-confirm` | Over, only when `inst_phone_confirm=1` (otherwise 403 "Phone confirmation is not switched on (Setup, Q6)") | `{name, note}`: "Confirmed by phone with Dr …". Only for an unsigned visit. The job moves `signoff_wait → done` when every `done` visit then counts as signed |

**Site visits** [inst_jobs]

| Route | Who | Notes |
|---|---|---|
| `GET /api/inst/stage-choices` | Over | Active stage templates of the visit departments with their items, plus the 50 most used stage names (for name matching) |
| `GET /api/inst/site-visits` | Eng, Over | Per linked project: resolved stages and how they matched, progress, visit jobs, planned-device count. Plus the lists **Coming up**, **Visit stage not found**, **Stage finished before visits were switched on** and **New fit-outs with no devices listed** |
| `POST /api/inst/projects/:id/site-visits/:n` | Over | Plan visit n by hand (`liveProject`), `{mode: check\|install}` (default: Setup's mode for visit n). 409 "Site visit 1 already exists: J-…" while a job for (project, n) that is not cancelled or declined exists. Devices as in 14.6.11 |
| `POST /api/inst/projects/:id/site-visits/:n/not-needed` | Over | `{reason}`. Fills `visitN_skip`, logs it, and notifies the other oversight person |
| `GET /api/inst/project-tags?project=ID` | `canSeeTag` | The tag of 3.3, plus `visit1_pending` and the ids of the stages after visit 1's stage, for Site's warning (Q14 a, 14.6.11) |

**Warranties, service, alerts**

| Route | Who | Notes |
|---|---|---|
| `GET /api/inst/due?type=warranty\|service&within=&ended=&missing=&group=clinic\|project&kind=` | Eng, Over | Section 7.5 |
| `GET /api/inst/due.csv?…` | Eng, Over | The same, as UTF-8 with a BOM so Excel shows Arabic. Every cell goes through `csvCell()` (14.8). Writes an activity row (who, which filter) |
| `POST /api/inst/alerts/:id/handle` | Eng, Over | `{outcome: book_check\|reviewed\|already_done\|skip\|make_job, note, device_ids?, done_date?}`. 7.3–7.4. `book_check` makes a `warranty_check` job with `due_by` = the day before the earliest end among its devices (`due_reason='warranty_end'`, **Check before**). `reviewed` and `skip` need a reason; when an engineer gives them, the coordinator and the CEO get a normal notification with the reason |
| `POST /api/inst/service-jobs` | Eng, Over | `{device_ids}`: "Make service jobs for these", one job per clinic |

**Import** (section 8) [inst_register]

| Route | Who | Notes |
|---|---|---|
| `POST /api/inst/imports` | Eng, Over | Raw upload with `x-file-name`, ≤ 10 MB, `.xlsx` or `.csv`. The file is stored as an Installation paper and linked to the import |
| `PATCH /api/inst/imports/:id` | Eng, Over | `{sheet, header_row, mapping, options, clinic_decisions}`. Records `mapped_by`, `mapped_at`. After a check, the status goes back to `mapped` and `preview_token` is cleared |
| `POST /api/inst/imports/:id/check` | Eng, Over | The dry run. Records `checked_by`, `checked_at` |
| `GET /api/inst/imports/:id/rows?result=&page=` · `GET …/check.csv` | Eng, Over | The CSV goes through `csvCell()` and writes an activity row |
| `POST /api/inst/imports/:id/commit` | Over. **Idem** | `{preview_token, leave_out_problem_rows}` |
| `POST /api/inst/imports/:id/undo` | Over | `{reason, include_ids?}`. 14.8 |
| `POST /api/inst/imports/:id/abandon` · `GET /api/inst/imports` | Eng, Over | |
| `GET/POST/PATCH /api/inst/import-layouts` | Eng, Over | Saved column layouts (switched off, not deleted) |

**Photos.** These use Site 1.3's photo handlers, with the table and access check as parameters (11.3).

| Route | Who | Notes |
|---|---|---|
| `POST /api/inst/photos?clinic=ID&step=&source=&taken_at=&exif_taken_at=&w=&h=&compressed=` | Eng, Over; Rec with `step=intake` only, for a clinic it may look up. **Idem** | Raw body. Types `.jpg .jpeg .png .webp .heic .heif`, with magic bytes checked for JPEG, PNG and WebP. At most `SITE_PHOTO_MB`. Computes `sha256` |
| `POST /api/inst/photos/:id/thumb` | The uploader | JPEG ≤ 300 KB, as in 1.3. **Once only**: while `thumb_name` is empty and the photo is not attached; otherwise 409. The phone sends the thumbnail right after its photo and before the item that attaches it |
| `GET /api/inst/photos/:id/view\|thumb\|download` | Engineers and Over: access to what it is attached to (`canSeeJobFull` for job, visit, event and message photos). Rec: only `intake` photos it uploaded, on its department's calls. An unattached photo: only its uploader and Over. `check` photos also for `canSeeTag` on the project | `fileHeaders`, `Cache-Control: private, no-store`. 404 for deleted rows except for Over |
| `DELETE /api/inst/photos/:id` | Coord | `{reason}`. Removes the file and keeps the row; the report shows "Photo removed by … : reason" in its place. If the visit was signed, the CEO gets a normal notification. Asks for a fresh two-step code (1.5's step-up) |

Photos are attached the A7 way: an item route accepts `photo_ids` only for photos uploaded by the caller, of the same
clinic, with `attached_type IS NULL`; otherwise 400 "Photo not found." Attaching happens inside the item's
transaction. Only photos attached by a visit's start or report count and show as before or after photos; a note's
photos show under that note.

**Settings and others**

| Route | Who | Notes |
|---|---|---|
| `GET /api/inst/settings` | Over | Every key of 4.6, plus the preview counts of 6.11 |
| `PUT /api/inst/settings` | Over (`inst_signer_roles`, `inst_phone_confirm`, `inst_close_unsigned_by`: CEO only, with a fresh two-step code) | Validated per key; logged old → new; the other oversight person is told |
| `GET/PUT /api/inst/categories` | Over / Over | Label, interval, needs, counter, sort, active. Logged old → new |
| `POST /api/inst/restore-tools` · `POST /api/inst/restore-email` | Over | 4.7 step 6 |
| `GET /api/site/pack` | As 1.3 | Gains the Installation branch (14.10) |
| `POST /api/test/site-jobs` | Only with `DENTFLOW_QA=1` (404 otherwise) | Gains `{job:'inst_morning'\|'inst_remind', now}` (14.7) |

### 4.9 Rollback notes

The previous release (1.5, two-step sign-in) must keep working on a database that 1.6 has upgraded (ruling R1). 1.5
carries 1.4's Setup, papers, alert and offline code unchanged, so the traps below are 1.4's code running as 1.5. (If
you choose another placement in Q8, "the previous release" is whichever release Installation follows.)

- **New tables.** 1.5 never reads the new tables. Nothing existing has a new column, so every table that existed in 1.5
  shows SAME in the check after update. The new table names go in the `--ignore` list for this go-live only.
- **Deletes still work.** Deleting a file, a Calls log row or a level on 1.5 still works, because every new reference to
  them is `ON DELETE SET NULL`.
- **The Setup traps.** On 1.5:
  - saving **Setup → Departments & tools drops the `inst_*` tool keys**, because `deptChanges` keeps only 1.5's
    `ALL_MODULES` (`server.js:1759` on 1.2); the once-only seed will not add them back;
  - saving **Setup → Email drops `service`** from `email_types`, because 1.5's save list (`setup.js:215` on 1.2) does
    not hold it; the once-only flag will not add it back.

  So the rollback runbook says "Do not save Setup → Departments & tools or Setup → Email while on 1.5", and the 1.6
  start-up checks (4.7 step 6) offer to switch both back on. Test 31 covers both.
- **Papers.** 1.5 lacks the refusal to delete a linked paper, and its A7 checks do not know `inst_links`. The runbook says
  "While on 1.5, do not delete papers and do not attach Reception's call files to requests."
- **Stuck banners.** On 1.5, urgent Installation banners cannot be cleared by opening the item, because 1.5's
  `OPEN_TYPES` lacks the new types. People use **Mark all read**; this is a runbook line, and test 31 checks it works.
- **Old links.** On 1.5, links such as `#/dept/<id>/inst_jobs?item=…` open the department's first tool without error
  (test 31).
- **Projects created during a rollback** get `armed_at` = their own creation time when 1.6 returns (4.7 step 5), so the
  safety net covers stages they finished while 1.5 ran.
- **Waiting phone items.** 1.5 has 1.3's offline engine, which would send 1.6's waiting items, get 404 from the missing
  routes, and park them under "Needs your attention" (Site 17.9.4). So:
  - the rollback runbook has a **gate**: before rolling back, every engineer's phone shows **All sent**;
  - if an item was still sent to 1.5, 1.6's `offline.js` re-queues automatically every "attention" item whose error was
    a 404 or an unknown route, once `/api/me` reports version 1.6 or later (11.3, 14.10). Nothing is lost, and the
    `Idempotency-Key` keeps it to one delivery.

---

## 5. The screens

**The look** is the Stage 1 look throughout:
- refined dark with the warm light behind the panels;
- the Stage 1 typeface and type sizes, with Western digits;
- **one gold button per screen**, which is always the next step;
- a word with every status colour;
- the Stage 1 icon set;
- large touch targets and comfortable side margins on phones;
- no sideways page scroll on a small phone, a large phone or a laptop, with tables scrolling inside their panel.

Doctor, clinic, device and person names written in Arabic read right to left without flipping the layout, and very long
names wrap. Screens are in English; Arabic Installation screens come later with the other departments. The builder's
detail is in 14.5.

### 5.1 Jobs — the engineer's home (phone first; also the Jobs tab on a laptop)

- **At the top:**
  - a search box, "Find a clinic, doctor, phone or serial". This is the most-used action when a doctor rings an engineer
    directly;
  - Site 1.3's sending chip: "All sent", "Offline", "3 waiting to send" or "Sign in to send 3 items".
- **Sections**, each hidden when empty:
  - **Needs you now**: plans returned to you (red "Returned"), answers to your questions, today's visits booked for you,
    and signatures you can still collect (**Sign later**, within 7 days).
  - **New — to check**: one card per job, "Clinic stopped" jobs first, then oldest first. Each card shows the urgency
    word ("Clinic stopped" in red), the clinic, doctor, kind, devices, how long ago, and the first two of the doctor's requests, with
    **I'll take this**.
  - **My jobs**: jobs being checked by me, plans waiting for approval, approved jobs not booked yet, and calls I passed
    to the coordinator.
  - **Coming up**: visits booked for the next 7 days, by day. Each card has tap-to-call, **Open map** and a parts word
    ("All parts in hand" or "1 part not in hand" in red).
  - **Needs another visit.**
  - **Devices to list**: new fit-outs with no devices listed yet, each with its shared quotation.
  - **Devices to install**: projects with planned or delivered devices whose expected install date is within 14 days
    or has passed and that are not on an installation job yet, each with **Plan installation** (6.12).
  - **Site visits coming up**: projects whose visit stage is at 80% or more, or ends within 7 days, with no alert.
  - **Snags for us**: Site 1.3's tool, shown as a count with a link, so all field work starts from one screen.
  - **Due soon**: "4 warranties end within 30 days · 9 devices due for service", which opens Warranties & service.
- **Gold button:** the main action of the first card (**Start visit** when you have a visit today; otherwise **I'll take
  this** on the first card of **New — to check**, which is the oldest "Clinic stopped" job if there is one, else the
  oldest new job). Every other card's button is the quiet style.

### 5.2 The job page (phone and laptop; one page for the whole life of a job)

- **Top line:** "J-87 · Repair · Clinic stopped", the status word, and the step tracker **Call · Check · Approval · Visit
  · Signed**, with the current step written out.
- **In order below it:**
  1. **The doctor's requests.** Always first, as numbered quoted lines. Each later shows its plan answer and the result
     of each visit. Requests added later are marked "added during the check", "added after approval" or "added on
     site". An installation made with **Plan installation** may have none.
  2. **Clinic.** Name, doctor, area, tap-to-call, map and the "check details" flag. The caller, phone and best time, and
     a link to the Calls & visits row.
  3. **Devices.** One card each, showing:
     - category, brand and model, D-number, serial and room;
     - install date and who installed it (or the expected dates, for a planned device);
     - the warranty word: "In agent warranty — 14 months left", the "Agent only" tag with the agent's phone, or "Out of
       warranty since 03/2026"; for an imported device not yet checked on site, "(from import, not checked)";
     - last and next service;
     - warnings: "Repaired 34 days ago — J-61" (repeat fault), "No stabiliser recorded", "Tap water recorded";
     - a **History** expander with the last 5 timeline events.
  4. **Linked project** (summary view): name, phase, the two visit stages with their %, and the papers shared with
     Installation.
  5. **The plan**: a form while it is your turn, read-only after, with earlier versions folded and their notes. A change
     waiting for approval shows beside the approved plan, never instead of it.
  6. **Approval line**: "Approved by Mohamed (coordinator) · 10:42", or "No approval needed (Setup)" for a site visit
     when that switch is off.
  7. **Visits**, each with its report and signature preview (enlarges on tap), and who signed: "Signed by Dr Hany
     (doctor)", "Covered by Dr Hany's signature on visit 2", or amber "Sign-off missing — doctor not here". (Stand-ins
     such as "Signed by Mona (nurse)" appear only once you allow them, Q6.)
  8. **Questions** thread. Messages marked **For the caller** are the only ones Reception sees.
  9. **History.**
  10. **Seen by** (for the sender, the coordinator and you).
- **Gold button:** it changes with the step: **I'll take this** → **Write the plan** → nothing while waiting →
  **Start visit** (booked engineers) → **Next: doctor's sign-off**. A quieter button stays in the same place: **Ask the
  coordinator**, **Put it back** or **Ask to move the visit**. **Cancel job** (oversight) is set apart, and so is
  **Close — not signed** (on a job waiting for sign-off, for whoever Setup allows, Q13).

### 5.3 The plan form (engineer; phone or laptop; works offline)

- **What I found.** It starts with a one-line summary of each device (warranty, last service, open jobs) filled in by
  Roots, then the engineer's finding and likely cause.
- **Devices.** The job's devices; the engineer can add or remove one while checking.
- **The fix.**
- **Expected outcome.** One of: Fully working / Working with a temporary fix until a part arrives / Assessment only /
  Handed to the agent. For installation jobs and install site visits it is always **Installed and working**, and for
  check site visits always **Checked**. Plus a note.
- **Who pays.** One of:
  - Agent's warranty — agent does it;
  - Agent's warranty — we do it with the agent's OK;
  - MK Roots warranty;
  - Service contract;
  - Chargeable — with a price note and "Price agreed with the doctor? Yes / No";
  - Goodwill;
  - Not known yet.
- **Timeline.** Visit date, from–to time (or **When the parts arrive**), expected hours on site, number of visits (1–5),
  and "Clinic fully working by". **Solved by phone — no visit** replaces the timeline with what was advised.
- **Who should go.** Engineers, with "me" ticked.
- **Tools, parts and papers.** Lines with suggestions from earlier plans:
  - **Tools**: item and quantity.
  - **Parts**: part, part number, quantity, unit, device, and where it comes from: our stock / to order / from the agent
    / the doctor provides.
  - **Papers**: the paper, and either "we have it" (attach or pick) or "office to prepare". Examples: warranty card copy,
    agent's authorisation letter, Ministry of Health X-ray licence copy, quote, blank service report.
- **The doctor's requests.** Each line needs **Will do on this visit**, **Can't do** (why) or **Later** (why). **+ The
  doctor asked for something else** adds a request the doctor gave during the engineer's check call, marked "added
  during the check".
- **Note for the approver.**
- **Warnings** are shown and never block:
  - "Under the agent's warranty: only the agent may open it", when a device is agent-only and Who pays says we do it;
  - "Price not agreed yet", when the job is chargeable;
  - "Visit date is after **Check before** (warranty ends 11/11)", for a check booked from a warranty alert;
  - "Visit date is after **Visit by** (15/10)", for site visit 1.
- **Gold button:** **Send plan for approval**.

### 5.4 The approval card (you or the coordinator; built for a phone, two taps from the red banner)

- **One scroll shows:**
  - "J-87 · Clinic stopped · Capital Dental · Dr Hany";
  - the devices with their warranty word, the "Agent only" tag and, for imported devices not yet checked on site,
    "(from import, not checked)";
  - the doctor's requests, each beside its plan answer;
  - the finding and the fix;
  - "Thu 15 Oct 10:00–12:00 (2 h) · Tarek + Youssef · **Visits approved: 1**", with "Check before 10/11" or "Visit by
    15/10" in red when the date is later;
  - "Parts: 1 of 2 in hand (RO cartridge — to order)", the tools count, and "Papers: 2 (1 for the office to prepare)";
  - the expected outcome, who pays and the price note;
  - what changed since the previous version, in words ("Added: 1 part");
  - "Also opened by: Mohamed (coordinator), 10:41".
- **Warnings that need a tick before Approve:**
  - "Warranty status changed since this plan was written: …";
  - "Warranty edited 2 days ago by Tarek: Agent only Yes → No" (any warranty detail edited since the device's last
    approved plan);
  - "I accept this may affect the manufacturer's warranty" (agent-only).
- **Buttons:**
  - gold **Approve**. For the coordinator, it opens a short sheet "Book now: Thu 15 Oct 10:00 · Tarek + Youssef —
    Change" with **Approve and book** and **Approve only**. For you it says "The coordinator will book the visit
    (suggested: …)";
  - **Return with a note** (note required);
  - **Decline** (reason required, for Installation), with an optional **What to tell the doctor** line, which is all the
    caller sees. Set apart.
- **When the other approver was faster:** the card calmly shows "Already approved by Mohamed at 10:42" (or returned, or
  declined), with nothing to do.
- **When the job's devices changed after the plan was sent:** "The devices on this job changed — the engineer must send
  the plan again", with nothing to approve.

### 5.5 Book the visit (coordinator; laptop or phone)

- **Fields:** the engineers to choose from (each with their other visits that day), date, time window, expected hours
  and a note, all pre-filled from the plan.
- **Warnings that never block:** "Parts not in hand: 1 line (to order)" and "Tarek already has 2 visits that day".
- **Moving.** A move needs a reason; cards then show "Moved 2×".
- **Adding a person.** The coordinator can add or swap engineers on a booked visit at any time before it starts; only
  booked engineers can start it.
- **You as a stand-in.** You see the same screen. When you book, move or cancel a visit, the coordinator is told.
- **Gold button:** **Book visit**. **Cancel visit** is set apart.

### 5.6 The visit report (phone; works with no signal)

One scrolling screen with a sticky bottom bar holding the gold button. The bar never covers a field or the title on a
small phone, and progress is saved on the phone after every section.

**The device part depends on the kind of job**, and nothing else on the screen changes:

| Job | Device part | Outcome choices |
|---|---|---|
| Repair, service, warranty check, other | **2. Each device** | Fixed or checked — job done / Needs another visit / Handed to the agent |
| Installation job, or a site visit set to **install** (Q1) | **8. Installing** instead of 2; the site checklist is optional | Installed — job done / Needs another visit |
| Site visit set to **check** | **9. The checklist** instead of 2. No device results and no service dates | Checked — all OK, or Points to fix (set by the checklist) |

1. **Before photos.** The camera opens. At least the Setup minimum (at least 1). Skipping them needs a reason, such as
   "Device already opened by someone else". The hint by the camera reads "Don't photograph patients or patient
   screens." A photo picked from the gallery instead is marked **From gallery**.
2. **Each device** (repairs, services, warranty checks, other jobs):
   - the result: Working / Checked OK / Fixed / Temporary fix / Not fixed / Removed;
   - what was done;
   - the counter reading for counting categories;
   - **Next service date**, pre-filled with today plus the interval. It is required when the device has an interval;
     otherwise the card says "No regular service". A date more than two intervals away needs a reason;
   - **Details checked on site** (a tick, with an optional nameplate photo);
   - **Leave it switched off — not safe**.

   **Add a device found here** creates a new device with a nameplate photo.
3. **Parts used.** Lines with part, part number, quantity, new part's serial, old part's serial, what happened to the old
   part ("Returned to the agent" / "With the engineer" / "Left at the clinic" / "Scrapped") and who covers it. A
   quick-pick lists the approved plan's parts; those are marked **In the plan**. Any other part is marked **Not in the
   plan** and needs a reason.
4. **The doctor's requests.** **Every** request on the job that is not already done, including those added after
   approval: Done / Partly / Not done / Later, each with a note. A request answered "Can't do" in the plan starts as
   "Not done" with the plan's reason, for the engineer to confirm. **+ The doctor asked for something else** adds a new
   request with its result. The report cannot be saved until every request has a result.
5. **Tests done.** Ticks.
6. **After photos.** At least 1.
7. **Outcome** (the choices of the table above):
   - **Fixed or checked — job done**, or for installs **Installed — job done**;
   - **Needs another visit**, with why: waiting for parts / the agent must come / more work;
   - **Handed to the agent**, with the agent's ticket number (repairs only);
   - for a check site visit, Roots shows **Checked — all OK** or **Points to fix** from the checklist.

   **Next steps.**
8. **Installing** (installation jobs and install site visits), one row per device on the job:
   - **Installed**, with today's date as install date, the serial confirmed by a nameplate photo, and firmware, power
     protection, earthing and water source;
   - or **Not installed**, with why: Not delivered / Site not ready / The doctor asked to wait / Other, and a note;
   - **Next service date** for an installed device that has an interval, pre-filled with today plus the interval;
   - **Leave it switched off — not safe**.

   **Installed — job done** needs at least one device installed. A device marked Not installed is then taken off this
   job with its reason and stays Planned or Delivered, so it can go on a later installation (6.12). **Add a device found
   here** works as in item 2. An install site visit also shows the site checklist (item 9) for any point still open; it
   is optional there.
9. **The checklist** (check site visits): the checklist of 6.11, step 7. It records no device results and no service
   dates; each device's history gets one line, "Site points checked: 5 OK, 1 to fix".
- **Gold button:** **Next: doctor's sign-off**.

### 5.7 The doctor's sign-off (the hand-over screen)

- **Full screen with no menu**, so the doctor sees only this.
- **The summary**, in large type:
  - the clinic, date and the engineer's name;
  - the devices, as the kind of visit records them: each device with its result (repairs, services, checks); each
    device **Installed** with its serial, or **Not installed** with why (installs); or the checklist as "12 points OK,
    2 to fix" with the points listed (check site visits, which show no device results);
  - the parts;
  - **each** of the doctor's requests with its result, including any added today;
  - the next service dates (none on a check site visit);
  - the number of before and after photos ("3 before, 2 after; 1 from the phone's gallery");
  - **earlier visits of this job with no sign-off**, each with its own short summary, when there are any;
  - the statement in English and Arabic (4.5): the **work** statement for repairs, services and checks, the **site**
    statement for a check site visit, and the **hand-over** statement for an installation ("the devices listed as
    installed were installed and handed over to my clinic today"), plus one line per earlier visit it also confirms.
- **Signing:**
  - **Type your full name**.
  - Choose **I am**: Doctor. Until you answer Q6, that is the only choice. Other roles appear only once you allow them;
    any role other than Doctor then asks "Why is the doctor not signing?" in a few words.
  - A live handwriting preview shows the stamp line "<name> (<role>) · <clinic> · <date> <time> · collected by
    <engineer>".
  - An optional remark.
- **Name checks.**
  - If the typed name does not match the doctor on file, a soft note says "Not the doctor on file (Dr Hany Fawzy) —
    please check the spelling." It never blocks, and the sign-off is listed for a second look (6.8).
  - If the typed name is the name of someone who works in Roots, the screen refuses it: "This is the name of an MK Roots
    user. The doctor or the clinic's staff must sign."
- **Gold button:** **Sign**. Then "Thank you. Please hand the phone back.", and the engineer taps the gold **Save visit**.
- **The doctor cannot sign:** a quiet link asks for a reason: Doctor not here / Refused to sign / Other. The visit is
  saved with an amber **Sign-off missing**, and the coordinator is told. If the work is finished, the job waits as
  **Waiting for sign-off**. Then, in this order of preference:
  - an engineer who went collects the doctor's signature within 7 days (**Sign later**);
  - or the doctor signs at the next visit of the same job, which also confirms this one;
  - or, only once you allow it (Q6), the coordinator records "Confirmed by phone with Dr …";
  - otherwise the coordinator or you close the job as **Closed — not signed**, with the reason (Q13). This is also the
    end for "Refused to sign" when the doctor will not change their mind.

### 5.8 New service call (coordinator or Reception, laptop; under one minute)

- **Where it opens from:**
  - **New job** on Jobs;
  - **New service call** on the board and the Overview (oversight);
  - Reception's **Service calls** tab;
  - **Make a service call** on any Calls & visits row, which fills in the caller, phone and subject and keeps the link.
- **Fields:**
  - **Clinic**: one search over name, doctor, phone and area, or **+ New clinic** (name, doctor, phone, area; duplicate
    guard).
  - **Who called**: name and phone, pre-filled from the clinic.
  - **What kind**: Repair — something is wrong / Service — routine maintenance / Install a device (one the doctor
    asks for) / Warranty check / Other. A fit-out's planned devices are not installed from here: they start from the
    project with **Plan installation** (5.11), which needs no doctor's words.
  - **How urgent**: Clinic stopped — can't treat patients / Partly working / Can wait.
  - **Which device(s)**: the clinic's devices as ticks by room, each with its warranty word, or **Not sure which
    device**.
  - **The doctor's words** (required): "Type what the doctor said, in their words", plus **+ Another thing the doctor
    asked for**.
  - **Best time to visit.**
  - **Photos or videos the doctor sent** (WhatsApp files).
  - **Note for the engineers.**
- **Gold button:** **Send to Installation**. For an engineer (until you answer Q11) it reads **Pass to the
  coordinator**.
- **Afterwards:** the screen shows "Sent as J-87", and the Seen by line fills in.

### 5.9 Service calls (Reception's tab)

- **Shows:** the form of 5.8 and **Calls we sent**, the calls its department sent, each with:
  - J-number, clinic, doctor, kind;
  - urgency word and status word;
  - visit date and time and the engineers' first names;
  - the last update;
  - Seen by on its own calls.
- **Questions for the caller** appear here to answer.
- **Add a request** on a call that is not finished, when the doctor rings again with something else.
- **Gold button:** **New service call**.

### 5.10 Clinics & devices (list)

- **Shows:** a search box and filters: area, "check details", "not checked on site yet", imported, warranty ending,
  warranty with no start date, service due, and (oversight) voided.
- **Each row shows:** clinic, doctor, area, number of devices, "2 warranties ending", "3 due for service" and open jobs.
  50 per page.
- **Quiet buttons:** **Import** and **Warranties & service** (oversight on a laptop).
- **Gold button:** **Add clinic**.

### 5.11 The clinic page

- **Header:** contact details, hours and map, plus the C-number.
- **Tabs:**
  - **Devices**: grouped by room, with sub-devices indented under their parent.
  - **By project**: for each linked project (summary view), its devices with expected and actual delivery and install
    dates and warranties, the status of visit 1 and visit 2, its jobs, and the project's installation timeline in date
    order, with what is planned shown beside what happened. A passed expected date shows in red ("Expected install
    12/10 — passed"). **Plan installation** lets you tick the planned or delivered devices to install, and turns them
    into one installation job (6.12); devices already on an installation job or on an install site visit cannot be
    ticked.
  - **Jobs.**
  - **Timeline**: every clinic, device, warranty, job and visit event, newest first, including changes to the clinic's
    own details (old → new).
  - **Papers.**
- **Quiet buttons:**
  - **New job** and **Installation file** (the print view, 5.21);
  - for oversight: **Link a project**, **Merge with…** and **Void (wrong entry)**, set apart.
- **Gold button:** **Add device**.

### 5.12 The device page

- **Sections:**
  - Identity; Supply (supplier, agent, invoice, delivery); Installation (expected and actual dates, who, firmware,
    power, earthing, water);
  - **Warranties**: one row per warranty with kind, provider, basis, start, end, scope, activation, the "Agent only"
    tag and the word;
  - Service: interval, last, next and counter history;
  - Site needs; X-ray licence (X-ray categories only); sub-devices; photos; papers;
  - **History**: dated events, newest first, each opening its job or visit, with who made each change, when and from
    where (by hand, import or visit).
- **Status words:** "Not checked on site yet" (imported), "Out of service", "At the agent", "Replaced by D-1102" and so
  on.
- **Quiet buttons:**
  - **Edit** (needs signal), **Add warranty**, **Add note**;
  - **Change status** (Out of service / At the agent / Moved / Replaced by… / Removed, each with a reason);
  - **New job for this device**;
  - **Void** (oversight), set apart.
- **Gold button:** **Details checked on site** while the device is not checked. It works during a visit at this clinic,
  or with a camera photo of the nameplate taken today; from the office it only records "Checked (no visit)" and the
  device stays "Not checked on site yet". Otherwise the gold button is **New job for this device**.

### 5.13 Add device (phone and laptop; works offline)

- **The short required set:** clinic (pre-filled), category, brand, model, serial (or tick **Serial unknown**), room and
  status. Plus **Photo of the nameplate** with the camera.
- **For a planned device** (a new fit-out): the project, and the **expected delivery** and **expected install** dates.
- **More details** opens the rest:
  - supply and installation;
  - warranties: a manufacturer warranty with its basis to fill, and an MK Roots warranty pre-filled only once Setup holds
    a length (after you answer Q4);
  - service interval and site needs (both from the category);
  - X-ray licence;
  - notes.
- **After saving:** **Add another like this** copies category, brand, model, room and the expected dates for the next
  serial, so a project's six chairs take seconds.
- **Gold button:** **Save device**.

### 5.14 Warranties & service (part of Clinics & devices; the owner's warranty list page)

Two tabs:
- **Warranties ending.** Windows: 30 (default) / 60 / 90 days, "Ended in the last 90 days", "Start date missing", "Not
  activated" and "All active".
- **Service due.** Overdue first, then due within 14 / 30 / 90 days.

**Group by: Clinic | Project.**
- Each group shows the clinic or project name, doctor, area and tap-to-call.
- Each row shows the device, D-number, serial, warranty kind and provider, start, end, a word, and what has been done.
  - The word: "Ends in 12 days" (amber), "Ended 3 days ago" (red), "Service overdue by 9 days" (red).
  - What has been done: "Check booked — J-90", "Reviewed by Tarek: no action needed (agent will inspect)", or "Alert
    open".

**Buttons:**
- Per group: **Book a check before it ends** (makes a warranty-check job with these devices) or **Make a service job**,
  and **Reviewed — nothing to do** (with a reason).
- **Download (Excel CSV)**.
- **Gold button:** the first group's main action.

### 5.15 Import (laptop; engineers prepare, coordinator or you import)

- **Steps along the top:** Upload → Choose sheet and header row → Match columns → Check → Import.
- **Below the steps:** **Imports** history, with **Undo this import** (oversight). Section 8 has the detail.
- **Gold button:** the step's next action (**Next**, **Run the check**, **Import 226 rows**).

### 5.16 The Installation board (coordinator and you; laptop, and the same "Needs you" list on a phone)

- **Top line**, always shown to both of you: open jobs · waiting for approval · visits this week · warranties ending in
  30 days · service due · site visits due. Each number opens its filter.
- **Needs you**, with counts. Each item opens a side panel, and each is hidden when zero:
  - calls passed by engineers, to send on; plans to approve; approved jobs to book; questions waiting for the
    coordinator; "office to prepare" papers;
  - visits to reassign; visit decisions (could not visit, late or conflicting reports, reports from someone not booked);
  - jobs **waiting for sign-off**; **visits without sign-off** (every unsigned visit, including those on jobs that need
    another visit); **closed without sign-off** (the last 30 days, with the reason); **sign-offs to check** (6.8);
    devices left switched off; parts not available; **parts used outside the plan**;
  - warranty alerts open; service due; **warranties with no start date**; warranty checks not booked 7 days before
    their **Check before** date (in red); site visits due;
  - **Visit stage not found**; **Stage finished before visits were switched on**; projects whose site visits were
    switched off or marked "Not needed"; **new fit-outs with no devices listed**; **site visit 1 coming up with no
    devices listed** (in red); **site visit 1 past its Visit by date** (in red); **Site stages started before
    Installation visit 1** (Q14); projects waiting to be linked to a clinic;
  - **Expected dates passed**: planned or delivered devices whose expected delivery or install date has passed and that
    are not on an installation job, by project, with **Plan installation**;
  - possible duplicates; imports waiting to be imported;
  - "Installation tools are switched off" or "Service & warranty emails are switched off" (after a rollback, 4.7).
- **Open jobs**: a table with number, clinic, kind, urgency, status, age and engineer, with filters.
- **Next 7 days**: visits by day and engineer, as a plain list (no calendar widget).
- **Recent warranty and service changes (30 days)**: who changed which warranty detail (kind, scope, "Agent only", start,
  months, end, status), which devices were marked removed or replaced, which service intervals were set to none, and
  which next service dates were moved far ahead, from what to what.
- **Four plain numbers**: the median time to approval, the first-visit fix %, repeat faults within 90 days, and old
  devices not checked on site.
- **Gold button:** **New service call**.

### 5.17 Setup → Installation (new tab, coordinator and you)

Whenever one of you saves a change here, the other is told, with the old and the new value.

- **Project site visits:**
  - Two rows: "Visit 1 happens after: [stage]" and "Visit 2 happens after: [stage]". Each has a picker per active stage
    template (or **No visit n for this template**, Q1), extra "also match stages named…" words, a name for the visit,
    and what it does: **Check** or **Install** (pre-selected check for visit 1 and install for visit 2; you confirm).
    Both show **Not chosen yet** until the stages you name are entered.
  - Before saving, a preview line: "Applies to 6 projects in progress. 2 of them have already finished this stage; they
    will be listed on the board for you to decide. No visit is created for them automatically."
  - The departments whose projects get visits (Site Engineers), the "Coming up" % (80), **Site visits need approval**
    (on), **Visit 1 "Visit by"** (3 working days after its stage reaches 100%), and **Plan visit 1 at "Coming up"**
    (off, until you answer Q14).
- **Warranties:** alert days (30, your rule), final reminder days (7), MK Roots warranty months (0 = no suggestion, until
  you answer Q4).
- **Service:** reminder lead days (14), **Make service jobs automatically** (off, until you answer Q9).
- **Calls:** **Engineers may open jobs from a doctor's direct call** (off, until you answer Q11).
- **Sign-off** (only you can change these): **Who may sign besides the doctor** (nobody, until you answer Q6),
  **Phone confirmation counts** (off, until you answer Q6), and **Who may close a job without sign-off** (you or the
  coordinator, Q13).
- **Urgent:** "Clinic stopped" reminder after (2) hours.
- **Quiet hours:** from (20:00) to (08:00). The working days are the ones in Site's settings (Saturday to Thursday).
- **Minimum photos:** before (1; can only be skipped with a reason), after (1).
- **Morning check time:** (07:00).
- **Device categories:** label, default interval, default site needs, counter. Categories are switched off, never
  deleted.
- **Read-only:** the sign-off statements with their versions.
- **Elsewhere in Setup:** Departments & tools lists the three new tools with their descriptions (Service calls switched
  on for nobody until you answer Q12), and Setup → Email gains **Service & warranty**, ticked.
- **Gold button:** **Save**.

### 5.18 On the Site project (Site Engineers, Stages tab)

- **The tag.** The chosen stage carries one read-only tag, for example "Installation visit 1 after this stage · Booked
  Thu 15 Oct 10:00 (Tarek)", or "Done 15 Oct · 2 points to fix (request R-…)" with the point photos.
- **Before visit 1 is done.** The stages after visit 1's stage show "Installation visit 1 not done yet". Moving one of
  them from 0% to more asks "Installation has not checked the device points yet. Save anyway?". Saving is never
  blocked; the project then appears on the board under **Site stages started before Installation visit 1**. The
  warning stops once visit 1 is done, marked "Not needed", or its job is closed (Q14).
- **Delivered.** The Delivered confirmation adds the warning "Installation visit 2 not done yet". It is a warning only.
- **For oversight only, and only when the project shows "No stage matched"**, each stage has the control "Installation
  visit: 1 / 2" for this project. Otherwise the stages you named are used.
- **Papers.** On the project's Papers tab, each paper has a **Shared with Installation** tick for the project's own
  department and oversight.
- No gold button changes; the tag is information.

### 5.19 Installation's own projects

They keep all their 1.2 and 1.3 tabs (Stages, Papers, Requests, Problems, Photos…). They gain a **Devices** drawer tab,
shown when Clinics & devices is switched on, with that project's devices, warranties, jobs and installation timeline from
the register.

**Which to use, so nothing is entered twice** (2.2):
- **Work on devices at a clinic** (installing, servicing, repairing, checking) is always a **job**, from go-live on, so
  it gets a plan, approval, a visit and the doctor's sign-off. A device is marked installed only by a job's visit.
- **Installation's own projects** carry on for work that is not about devices at a clinic (for example preparing a
  showroom or a training day), and for projects already open at go-live. For those, the coordinator links the project
  to its clinic (**Link a project**, 5.11), so its devices appear in the register; their remaining installs are then
  planned as jobs with **Plan installation**, and the project's stages show progress only.
- **Stage submissions** on an Installation project are never used to record a device installation.

### 5.20 Overview tile (coordinator, and you if the Overview is switched on for you)

"Installation: open jobs 7 · waiting for your approval 2 · visits this week 5 · warranties ending in 30 days 4 ·
service due 9 · site visits due 1". Each number opens its filter. The Overview is shown to the CEO only when it is
switched on in Setup; it is off by default. The same numbers are always at the top of the board (5.16).

### 5.21 Installation file (print view, per clinic or per project)

- **Shows:** the clinic and project header, then every device with its full details, warranties, expected and actual
  delivery, install and handover dates and service history, then the jobs and visits with their outcomes and who signed
  (name and role).
- **How:** the browser's own print with a print layout; no extra program.
- **Gold button:** **Print**.

### 5.22 Papers

- Installation papers attached to clinics, devices, jobs or imports appear on their records.
- On the Installation department's Papers tab, they never crowd out the department's own papers: the usual list leaves
  them out, and a separate list, **Clinic & device papers**, shows them page by page. Your and the coordinator's
  company-wide Papers list leaves them out the same way.
- On a Site project's Papers tab, the **Shared with Installation** tick (5.18) lets Installation open that one paper.

---

## 6. How the work flows, step by step

The builder's detail for this section (status codes, checks and transactions) is in 14.6.

### 6.1 Statuses

**Job** (a word with every colour; tags sit beside the status, never instead of it):

| Word shown | Colour | Meaning |
|---|---|---|
| New — to check | Amber | Waiting for an engineer to take it |
| Passed to the coordinator | Amber | An engineer typed a doctor's direct call; the coordinator sends it on (Q11) |
| Being checked by Tarek | Gold tint | An engineer is checking it and writing the plan |
| Waiting for approval | Amber | The first plan is waiting for you or the coordinator |
| Returned — see note | Red | The first plan came back with a note |
| Approved — to book | Gold tint | Approved; the coordinator books the visit |
| Visit booked: Thu 15 Oct 10:00 · Tarek | Gold tint | |
| On site since 10:12 | Gold tint | |
| Waiting for sign-off | Amber | The work is finished, but at least one visit has no doctor's sign-off yet |
| Needs another visit | Amber | |
| Done — signed by Dr Hany (doctor) | Green | Also "Done — solved by phone", and "Done — confirmed by phone with Dr Hany" only once you allow phone confirmation (Q6) |
| Closed — not signed (refused) | Blue-grey | Closed by the coordinator or you because the doctor never signed, with the reason (Q13). Never counted as Done |
| Declined | Blue-grey | |
| Cancelled | Blue-grey | |

**Tags:** "Clinic stopped" (red), "Question waiting", "Parts 1 of 2 in hand", "Plan change waiting for approval", "Visit
overdue by 1 day" (red), "Visit by 15/10" (site visit 1; red once passed), "Check before 10/11" (a check booked from a
warranty alert), "Repeat fault" (red), "At the agent", "Sign-off missing" (amber, on a visit), "Sign-off to check",
"Part used outside the plan", "Request added after approval".

**Allowed moves** (anything else is refused with a plain message):

| From | To |
|---|---|
| New | Being checked (an engineer takes it) · Declined (oversight, with a reason) · Cancelled |
| Passed to the coordinator | New (the coordinator sends it on) · Declined · Cancelled |
| Being checked | New (put back) · Waiting for approval (first plan sent) · Approved (a site visit's plan, only when "Site visits need approval" is off) · Cancelled |
| Waiting for approval | Approved (you approve, or the coordinator chooses Approve only) · Visit booked (the coordinator chooses Approve and book) · Done — solved by phone (an approved "Solved by phone" plan) · Returned · Declined · Being checked (the author withdraws) · Cancelled |
| Returned | Waiting for approval (new version) · Cancelled. Another engineer can take it over |
| Approved | Visit booked · Cancelled. A plan change can wait beside it; the status stays |
| Visit booked | Visit booked (moved or re-booked) · On site · Done, Waiting for sign-off or Needs another visit (a report that also counts as the start) · Approved (the visit was cancelled or could not happen) · Cancelled. A plan change can wait beside it; the visit stays booked under the approved plan |
| On site | Done · Waiting for sign-off · Needs another visit · Approved (could not do the visit) |
| Waiting for sign-off | Done (every visit now signed: Sign later within 7 days, or the phone confirmation once you allow it) · Needs another visit (the coordinator decides more work is needed; the next visit's sign-off can cover the unsigned ones) · Closed — not signed (with a reason, Q13) |
| Needs another visit | Visit booked (another visit within the approved plan) · Done or Waiting for sign-off (the coordinator: no more visits needed; Done only if every visit was signed) · Cancelled. A plan for the next visit can wait beside it |
| Done, Closed — not signed, Declined, Cancelled | Final. "Same problem again" makes a new job linked to the old one |

**Visit:** Booked → On site → Done. Booked → Booked (moved). Booked or On site → Could not do. Booked → Cancelled. A late
or conflicting report, or one from someone not booked, goes to **Needs decision** and then to Done (accepted) or
Cancelled. The report is kept either way. A visit that started or was reported is never cancelled by a decision on a
plan. Only a visit that ends Done uses up one of the plan's approved visits and needs a sign-off; a visit that could not
happen or was cancelled does neither.

**Device:** Planned → Delivered → In use, and Planned or Delivered → In use (installed). In use ↔ Out of service. In use
↔ At the agent. Any status → Removed, or → Replaced (pointing to the new device). Voided and merged are separate marks.

### 6.2 A doctor's call becomes a job (coordinator or Reception; laptop; under one minute)

1. The call comes in. If Reception logs it in Calls & visits first, **Make a service call** on that row pre-fills the
   form and keeps the link.
2. **Pick the clinic.**
   - Pick it by name, doctor, phone or area.
   - If it is new, add it (name, doctor, phone, area); the duplicate guard asks "Is it C-7 Capital Dental?". A new
     clinic made here is flagged "check details".
3. **Pick the kind, urgency and devices.**
   - Kind: Repair, Service, Install, Warranty check or Other.
   - Urgency: Clinic stopped, Partly working or Can wait.
   - Tick the device(s), each shown with its warranty word, or **Not sure which device**.
4. **Type the doctor's own words** (required for a repair, service or installation). Each further thing the doctor asks
   for is its own line (up to 10). These become the job's **requests**: they are answered in the plan, given a result at
   the visit and shown on the doctor's sign-off. Attach the photos or videos the clinic sent.
5. **Send to Installation.** The job is created as New (J-87).
   - Every engineer gets an urgent alert.
   - When Reception sent it, the coordinator gets a normal notification.
   - The sender sees "Seen by Tarek, Youssef · 3 min ago" fill in.
6. **When the doctor rings again with something else.** Until the job is finished, the coordinator or Reception adds the
   new request to it (one rule for both).
   - Before a plan is approved, the engineer must answer it in the plan.
   - After approval, it is marked "added after approval", and the engineers and whoever approved are told.
   - Either way, it needs a result at the visit, and it appears on the doctor's sign-off.

Jobs that do not start from a call: routine services (7.4), warranty checks (7.3), the two site visits (6.11) and the
installation of a fit-out's planned devices with **Plan installation** (6.12). They follow the same steps from **Check**
on.

### 6.3 An engineer checks the job against the device and project records

1. **Take the job.** Any engineer taps **I'll take this** (needs signal). It becomes "Being checked by Tarek", and
   everyone else's urgent alert clears. A second engineer tapping a moment later reads "Already being checked by
   Tarek".
2. **Check.** The job page shows everything the engineer needs:
   - each device's details, install notes, the warranty words with basis and provider, the "Agent only" tag and the
     agent's phone, the last service and the last 5 history events;
   - repeat-fault and power or water warnings;
   - for a linked project, its summary view (phase, the two visit stages with %) and the papers shared with
     Installation, such as the quotation and the device layout. What more the engineers may read of a Site project is
     your decision (Q10).
3. **Ask or put back.** The engineer can phone the clinic from the card, ask the coordinator (or, for a call Reception
   sent, ask the caller) a question in the thread, or **Put it back** with a note. Putting it back makes it New again,
   and the other engineers are alerted again. If the doctor asks for something else during the engineer's call, the
   engineer adds it as a request at once, marked "added during the check"; the plan answers it like the others.
4. **A doctor who rang an engineer directly.** The engineer uses **New job** with the same form, so the doctor's words
   are captured at once. Until you answer Q11, it goes to the coordinator as **Passed to the coordinator** (urgent
   alert), and the coordinator sends it on to Installation in one tap. If you say yes to Q11, it starts as "Being
   checked by <me>", and the coordinator gets an urgent alert with **Cancel**.

### 6.4 The plan: the engineer's request for approval

The plan form (5.3) records:
- what was checked and found, and the likely cause;
- the devices it covers;
- the fix;
- the expected outcome;
- who pays;
- the visit date and time window, the hours on site, the number of visits (1–5) and "fully working by";
- who should go;
- **tools**, **parts** (with where each comes from) and **papers** (with "we have it" or "office to prepare");
- an answer for each of the doctor's requests;
- a note for the approver.

When it is sent:
- Roots stores version n, with frozen copies of the devices, lines and requests and Roots' own reading of every device's
  warranty state (the warranty snapshot).
- The first plan makes the job **Waiting for approval**.
- You and the coordinator, except the plan's author, get an urgent alert.

**What needs a new version after approval.** Logistics need no approval: ordered, in hand, packed, ready and
not-available ticks. But anything that changes what was approved needs version n+1 and a new approval:
- a device added or removed;
- a new tool, part or paper line;
- a larger quantity;
- a different "Who pays", expected outcome, visit date, number of visits or fix-by date.

**While a change waits for approval,** the job keeps its status and its booked visit, and shows "Plan change waiting for
approval". If the visit happens meanwhile, it is done and checked under the plan you already approved. The job's tools,
parts and papers lists, and the plan's answer to each of the doctor's requests, keep showing the **approved** plan; the
waiting change is shown beside them, never written into them.
- Approving the change makes it the plan: only then do its new lines, removed lines and changed answers replace the
  approved ones.
- Returning, declining or withdrawing the change affects only that version and changes nothing on the job: the job
  carries on under the earlier approved plan, and its booked visit stays booked.
- Only declining the **first** plan ends a job as Declined.

**Solved by phone.** A plan marked **Solved by phone — no visit** also needs approval. Approval closes the job as "Done —
solved by phone"; there is no visit, so there is no sign-off. So even phone fixes pass the CEO-or-coordinator check and
are counted.

### 6.5 Approve, return, decline or ask (you or the coordinator, whoever acts first)

- **Approve.** Roots first checks that you did not write the plan and that it is still the latest version waiting. Then:
  1. **Exactly one decision counts.** If the other approver was a moment faster, you read "Already approved by Mohamed
     at 10:42" (or returned, or declined), or "The plan changed — reload" if a newer version exists.
  2. **Warranty checks.** Roots re-reads every device's warranty. If anything changed since the plan was written, or if
     someone edited a device's warranty details since its last approved plan, the card shows what changed and you tick
     that you saw it.
  3. **Agent only.** If MK Roots would open a device under an agent-only warranty, you tick "I accept this may affect
     the manufacturer's warranty".
  4. **Devices.** If the job's devices changed after the plan was sent, nothing can be approved until the engineer sends
     the plan again.
  5. **The job moves.** When the coordinator approves: **Visit booked** ("Approve and book") or **Approved — to book**
     ("Approve only"). When you approve: **Approved — to book**, and the coordinator gets an urgent **Book the visit:
     J-87** with the plan's suggestion; you are never asked to book. A "Solved by phone" plan: **Done — solved by
     phone**. A change to an approved plan: the job keeps its status; if the change moved the date, the coordinator is
     asked to move the booked visit.
  6. **Alerts.** Both approvers' alerts for this plan clear. No other alert on the job is touched: a "device left
     switched off" or "ask to move" alert stays until it is dealt with.
  7. **Who is told** (9.2): the booked engineers, the plan's author and the sender.
- **Return with a note.** The note is required. For the first plan, the job becomes **Returned — see note**. For a
  change, only that version is returned, and the job carries on under the approved plan. The author gets an urgent
  alert (if the author is no longer active, every engineer does). Any engineer can revise; another engineer taking over
  is recorded. Version n+1 is sent, and the earlier version stays visible as "Version 1 — returned: <note>".
- **Decline.** The reason is required; it stays inside Installation. An optional **What to tell the doctor** line goes to
  the caller. For the first plan, the job becomes **Declined** (final), and the author and the sender are told, so the
  sender can call the doctor back. For a change, only that version is declined, and the job carries on under the
  approved plan. A decline never cancels a visit that has started or been reported.
- **Ask.** Approvers use the Questions thread; the question appears in the author's "Needs you now". It stays inside
  Installation unless the approver marks it **For the caller**.
- **The second approver** gets no notification. If they open the card, it shows who decided.
- **Site visits when "Site visits need approval" is off.** The plan is recorded as "No approval needed (Setup, set by …
  on …)" and the job goes straight to **Approved — to book**. This applies to site visits only.

### 6.6 Booking the visit (the coordinator)

1. **Book.** The coordinator gets "Book the visit: J-87" (urgent) or sees **Approved — to book** on the board. **Book
   visit** opens with the plan's date, time and engineers filled in, and can change any of them. You can book too, as
   a stand-in when the coordinator is away; the coordinator is then told (a normal note).
2. **Warnings, never refusals:** "Parts not in hand: RO cartridge (ordered, expected Wed)" and "Tarek already has 2
   visits that day".
3. **On booking:**
   - the job becomes "Visit booked: Thu 15 Oct 10:00 · Tarek";
   - the booked engineers get an urgent alert;
   - the sender gets "Visit booked — tell the doctor: Thu 10:00 (Tarek)";
   - for site visits, the project's department heads get a normal notification so the site is ready.
4. **Not booked in time.** An approved job not booked after 12 hours (2 hours for "Clinic stopped") reminds the
   coordinator once. For "Clinic stopped", the same reminder also tells you that you can book as a stand-in.
5. **Parts.** **Ask Admin & Reception to order** sends the to-order lines as one ordinary Roots request. Engineers tick
   the lines Ordered (supplier, expected date) → In hand. **Not available** (with a reason) alerts the plan's author and
   the coordinator: urgent when the job is "Clinic stopped", normal otherwise. The next step is a new plan version
   (alternative part), waiting, or cancelling.
6. **Papers.** "Office to prepare" papers appear in the coordinator's Needs you; attaching the file turns the line
   **Ready**. Tools can be ticked **Packed**.
7. **Moves.**
   - When the doctor asks to move, the coordinator moves the visit (with a reason; "Moved 2×" on the card).
   - An engineer who needs to move it taps **Ask to move** (reason, suggested date). The coordinator gets an urgent
     alert, which clears when the visit is moved or kept.
   - The coordinator can add or swap engineers until the visit starts.
8. **On the day.** At 07:00 each booked engineer gets "Today: Capital Dental 10:00 (J-87)…".

### 6.7 The visit and the report (engineer, phone, signal optional)

1. **Start visit.** Only an engineer booked on the visit (or the coordinator or you) starts it. It records the arrival
   and the before photos. A helper who came along is recorded as "went". If an engineer who is not booked sends a start
   or a report from a phone that was offline (for example, the visit was re-assigned meanwhile), Roots keeps it and the
   coordinator decides whether to accept it.
2. **The report (5.6).** Before saving, Roots checks that it has:
   - before photos (at least the minimum), or a reason;
   - after photos (at least the minimum);
   - the device part for this kind of visit (5.6):
     - **repairs, services, warranty checks, other jobs:** a result for every device on the job and every device added
       on site, and a next service date for every one with a service interval that is working, checked OK, fixed or
       temporarily fixed;
     - **installs** (installation jobs and install site visits): Installed (with the nameplate photo, serial, firmware,
       power protection, earthing and water source) or Not installed (with why) for every device on the job, and a
       next service date for every installed device with an interval;
     - **check site visits:** a result for every checklist line, and **no** device results or service dates;
     - a date more than two intervals away always needs a reason;
   - a result for **every** request on the job that is not already done, including requests added after approval and
     on site;
   - a reason for every part used that was not in the approved plan;
   - an outcome allowed for this kind of visit; an agent ticket for "Handed to the agent"; next steps for "Needs another
     visit";
   - the sign-off, or a reason why the doctor could not sign.

   If anything is missing, the phone names the first missing item.
3. **What Roots records**, all at once or not at all:
   - **Visit and job.** The visit becomes Done. The job becomes Done when the work is finished (Fixed or checked,
     Installed, or a check site visit with or without points) **and** every visit of the job is signed (4.4);
     **Waiting for sign-off** when the work is finished but a visit is unsigned; or **Needs another visit** for a
     temporary fix, waiting for parts, the agent or more work.
   - **The visit's day.** Roots records the day the visit really happened, taken from the phone when it is sensible
     (from the day before the booked date up to today), so a report sent three days later still records the right day.
     Otherwise it uses today and marks it.
   - **Devices (repairs, services, warranty checks, other jobs).** The last service date becomes the visit's day for
     working, checked, fixed and temporarily fixed devices, along with the new next service date, counter reading and
     firmware, and a history line for each. "Details checked on site" marks the device checked, with this visit. "Left
     switched off" makes it Out of service.
   - **Installs.** Each installed device becomes In use, with the visit's day as install date, the engineers as
     installers, its serial (confirmed by the nameplate photo), firmware, power protection, earthing and water source,
     its next service date, and a history line. It also counts as checked on site. Its install-based warranties start
     (7.1). The handover date is the day the doctor signs the hand-over statement (the visit's day, or the day of **Sign
     later**); handover-based warranties start then. With **Installed — job done**, each device marked Not installed is
     taken off the job with its reason and stays Planned or Delivered (6.12).
   - **Check site visits.** No device's status, service dates or verification change. Each checked device gets one
     history line ("Site points checked: 5 OK, 1 to fix").
   - **Parts and requests.** Part warranties are created. Each request gets this visit's result. Plan part lines used
     become Used. Parts not in the plan are listed on the job and the board, and whoever approved is told.
   - **Alerts.** Open service-due reminders for these devices are closed as "already done".
   - **Site visits.** The checklist results are stored and the points to fix are sent (6.11 step 8), on install site
     visits too.
   - **Snags.** If the job came from **Plan a visit for this snag** and the outcome is Fixed, the snag is marked fixed in
     Site's Snags list at the same time, with the after photos, so nobody has to enter it twice.
4. **Notifications are sent after saving (9.2).**

### 6.8 The doctor's sign-off and closing the job

1. **The hand-over.** After **Next: doctor's sign-off**, the phone shows the hand-over screen (5.7). The summary is built
   on the phone from exactly what the engineer recorded: job and visit number, clinic, visit day, the engineers, the
   devices as this kind of visit records them (results, installs, or the checklist), the parts, each request with its
   result, the outcome, the next service dates, and any earlier visit of the job still unsigned. That same summary is
   what Roots keeps as the record of what was signed.
2. **Signing.** The doctor types a name. Until you answer Q6 the role is always Doctor. The phone draws the typed name
   with the stamp line, the same way Roots signatures work. The doctor taps **Sign**; the engineer taps **Save visit**.
   Report and sign-off are **one** item: saved on the phone first, then sent.
3. **Roots checks the signature:**
   - the name is 2–120 characters, and is not the name of someone who works in Roots;
   - the role is Doctor, or one that you allowed in Setup (Q6), with a reason when it is not the doctor;
   - the statement fits the kind of visit: work, site check or hand-over;
   - the handwriting drawing is a valid Roots signature;
   - the statement is one of the known versions;
   - the summary matches the report the engineer sent: the same devices, results, parts, request results and next
     service dates.

   If the clinic's name, a device's serial or an engineer's name was changed in Roots while the phone was offline, the
   signature is still accepted, and the visit shows "Details changed since the doctor signed: clinic name". If the
   summary does not match the report, or the signer is a Roots user, the report is still kept: the visit goes to the
   coordinator to decide, and the job does not count as signed. Nothing is lost.
4. **The report locks.** Nothing can change it. Later remarks are **Notes after signature**, shown as "Added after the
   doctor signed".
5. **Sign-offs to check.** A typed name records what the engineer says the doctor confirmed (2.2). So the board lists,
   for a second look, sign-offs where: the name does not match the doctor on file; someone other than the doctor
   signed; the signature was collected later; the report arrived more than a day after the visit; or the report was
   finished within 15 minutes of the start.
6. **Every visit needs its own sign-off.** Your answer I16 is applied to every visit, not only the last. A visit saved
   without one, whatever its outcome, keeps an amber **Sign-off missing** tag, is listed on the board under **Visits
   without sign-off**, and is reminded the morning after and on day 6 (7.6), even while the job still needs another
   visit.
7. **The doctor cannot sign.** The visit is saved with "Sign-off missing" and the reason, and the coordinator is told.
   If the work is finished, the job waits as **Waiting for sign-off**. Then:
   - an engineer who went on the visit can collect the doctor's signature within 7 days (**Sign later**, built from the
     stored report); this is marked "signed later", and the coordinator is told;
   - or, at the next visit of the same job, the hand-over screen also shows the unsigned visit, and the doctor's
     signature covers it ("This also confirms visit 1 of 12/10"); this works after the 7 days too;
   - or, only once you allow it (Q6), the coordinator records "Confirmed by phone with Dr Hany, 15/10";
   - otherwise the coordinator or you (Q13) close the job as **Closed — not signed**, with the reason (refused, could
     not reach the doctor, doctor not on site, disputes the work, other) and a note. The other of you is told. The job
     is final, is never counted as Done, and stays on the board's **Closed without sign-off** list for 30 days.
     Warranties that count from the handover do not start; they show "Start date missing" until someone fills in the
     handover date.
8. **Closing.** The job reads **Done — signed by Dr Hany (doctor)** (or, once you allow them, "signed by Mona (nurse)"
   or "confirmed by phone with Dr Hany"). The coordinator and the sender are told. The alerts about this visit clear;
   any other open alert on the job (for example, a device left switched off as unsafe) stays until it is dealt with.

### 6.9 Not fixed, the agent, another visit, a visit that could not happen

- **Needs another visit.** The job becomes amber "Needs another visit" with the reason, and appears in the reporting
  engineer's Needs you now. What happens next:
  - another visit within the approved plan (number of visits not used up) is booked by the coordinator directly;
  - otherwise a plan for the next visit is sent and approved (two taps), and visit 2 follows the same report and
    sign-off.

  If the visit was saved without the doctor's sign-off, it is chased as in 6.8 step 6, and the next visit's sign-off
  can cover it.
- **Handed to the agent.** The agent's ticket number is recorded, the device becomes "At the agent" when taken away, and
  the job stays open. When the device is back and working, a short visit or the coordinator's **Close — no more visits
  needed** (with a note) closes it. If any visit was not signed, closing makes it **Waiting for sign-off**.
- **Could not do the visit.** Works offline, with a reason (clinic closed, doctor not available, no access, parts
  missing, other) and an optional photo. The visit becomes "Could not do visit", the job goes back to "Approved — to
  book", and the coordinator gets an urgent alert. It does not use up one of the approved visits and needs no sign-off.
- **Overdue.** A booked visit whose date passed without a start shows red "Visit overdue by 1 day". The next morning the
  booked engineers and the coordinator are told once.
- **Repeat fault.** A finished job is never reopened. **Same problem again** creates a new job linked to the old one. A
  fault on the same device within 90 days shows red "Repeat fault" and counts on the board.

### 6.10 Urgent jobs ("Clinic stopped")

- **Display.** The red word "Clinic stopped" shows on every card, and these jobs are sorted first.
- **Reminders.** Unanswered New jobs, unanswered plans and approved jobs not yet booked are reminded after **2 hours**
  (setting) instead of 12. The booking reminder also tells you that you can book as a stand-in.
- **Approval.** It stays two taps on the phone. "Approved by phone" is not in 1.6.0 (Q7).
- **At night.** "Clinic stopped" reminders wait for the night's quiet hours to end, but not for a day off (7.6).

### 6.11 The two project site visits (after the two fixed stages)

1. **Entering the stages** (Setup → Installation, the coordinator or you). For Visit 1 and Visit 2, Setup records:
   - the stage you named, picked from each active stage template, because templates word the same stage differently
     (or, if you say so in Q1, **No visit n for this template**, for example no visit 2 on short jobs);
   - extra names, to match projects whose stages were typed by hand or made before 1.3;
   - a name for the visit;
   - what the visit does: **Check** (the site's device points) or **Install** (install, test and hand over the
     devices). Visit 1 is a check; visit 2 is an install unless you choose otherwise (Q1).

   **Until they are entered, Setup shows "Not chosen yet", no visit is created automatically and nothing else
   changes.** The coordinator can still plan any site visit by hand. Whoever saves is recorded, and the other of you is
   told.
2. **Which projects** have visits:
   - every live, non-lab project of the departments chosen in Setup (Site Engineers by default);
   - any other project oversight links.

   Switching visits off for one project needs a reason, tells you, and stays listed on the board.
3. **Which stage is "the" stage.** Roots works it out each time a stage moves, first match wins:
   1. a stage made from the template stage you named;
   2. a stage whose name matches the template stage's name or one of the extra names;
   3. only when nothing matched: the stage oversight picked for this project.

   The site-visit list shows how each project matched: "Visit 1 follows: MEP rough-in (from template)", "(matched by
   name)", "(chosen for this project)" or, in red, **"No stage matched — choose one"**. Projects in progress with no
   match are listed on the board under **Visit stage not found**, so a renamed or deleted stage, or an edited template,
   never silently skips a visit.
4. **The trigger.** When a project's chosen stage reaches 100% for the first time, Roots creates the site visit job,
   with the clinic (made from the project if needed) and the project's planned and delivered devices (for an install
   visit, leaving out any device already on an installation job). It is titled "Site visit 1 — Nile Dental Center
   (after MEP rough-in)".
   - A slider moved 100 → 90 → 100, two people saving at once, or a re-run all create **exactly one** visit.
   - A visit the coordinator cancelled, or whose plan was declined, is never re-created automatically.
   - If creating the visit fails for any reason, the stage is still saved, and the 07:00 safety net creates the visit.
   - **Visit 1 has a deadline.** Its job gets **Visit by**: 3 working days (Setup) after its stage reached 100%, so the
     points are checked before partitions close the walls. The plan and the approval card warn when the visit date is
     later, and the board shows the job in red once Visit by has passed. Meanwhile Site sees "Installation visit 1 not
     done yet" on its later stages and is asked "Save anyway?" before starting one; it is never stopped (5.18, Q14).
   - **Planning visit 1 earlier (only if you say yes to Q14 c).** Roots creates visit 1's job when its stage reaches
     the "Coming up" point (80%) instead, so it is checked, planned and approved in advance and booked for the stage's
     end date. The visit itself still happens after the stage is done: starting it earlier shows "MEP rough-in is at 85%
     — start anyway?", and the answer is recorded.
5. **No bursts, no surprises.**
   - Nothing is created at upgrade or when the stages are first entered. Projects whose stage was already at 100% appear
     on the board under **Stage finished before visits were switched on**, with **Create the visit** and **Not needed**
     (with a reason; you are told).
   - The 07:00 safety net creates a missing visit only for a stage that reached 100% **after** visits were switched on
     for that project. This also covers stages finished while the previous version ran during a rollback.
   - From 80% (setting), or when the stage's end date is within 7 days, the project shows in **Site visits coming up**,
     with no notification. If no devices are listed for it yet, the board shows that in red.
6. **The same five steps.** Check → Plan (date, time, who, tools, papers) → Approval (if "Site visits need approval" is
   on; otherwise the plan is recorded as "No approval needed" and goes straight to booking) → Visit → Signed.
7. **What a site visit records** (phone, offline). It depends on what the visit does (5.6):

   | | **Check visit** (visit 1; visit 2 if you choose "check") | **Install visit** (visit 2 by default) |
   |---|---|---|
   | Devices | The checklist only. **No** device results and **no** service dates; each device's history gets one "Site points checked" line, and its status, service dates and "checked on site" mark do not change | One row per device: **Installed** (install date, nameplate serial, firmware, power protection, earthing, water source, next service date) or **Not installed** (why) |
   | Checklist | Required, every line | Optional, for points still open |
   | Warranties | Unchanged | Install-based warranties start on the visit's day; handover-based ones on the day the doctor signs |
   | Outcome | **Checked — all OK** or **Points to fix**, from the checklist | **Installed — job done** (at least one device installed; the others are taken off the job with their reason) or **Needs another visit** |
   | Sign-off statement | The **site** statement ("the checks described above were carried out at this site today") | The **hand-over** statement ("the devices listed as installed were installed and handed over to my clinic today") |

   - **The checklist.** It is built from the project's planned devices and their site needs. For each device and need
     (power and phase, dedicated circuit, earthing, water, drain, compressed air, suction, data point, floor box
     position, wall fixing, X-ray shielding, ventilation), the engineer taps **OK**, **Needs fixing** or **Not
     applicable**. Extra free lines can be added.
   - **Needs fixing** needs at least one photo, a note, the location and who fixes it: Site / the clinic / Installation
     / other.
   - **The rest of the report**: before and after photos, the work done, the doctor's requests (if any) and the
     outcome.
   - **Sign-off** by the doctor (stand-ins only once you allow them, Q6). On a construction site the doctor is often
     not there; the visit is then saved with "Sign-off missing", and 6.8 step 7 applies. The points to fix are sent
     at once either way (step 8).
8. **Findings go back as an ordinary Roots request.** When the report is saved, the points are sent on:
   - Points for **Site** become one Roots request from Installation to the project's department, titled "Installation
     site visit 1 at Nile Dental Center: 3 points to fix", with the numbered points and their locations. It gets the
     existing urgent alert, 12 h reminder, Seen by and accept/done rules, and the stage tag shows its status.
   - Points for **the clinic** go to the coordinator as a normal notification, so the coordinator can call the doctor.
   - Points for **Installation** become part of a follow-up.

   A signed report is never refused because of how Installation's Requests tool is set.
9. **What Site sees** is only the tag on its own project's stage, and the visit 1 warning on its later stages (3.3,
   5.18). The project's heads get a normal notification when the visit is booked, moved or done. **Delivered** gains
   the warning "Installation visit 2 not done yet"; it is a warning only.
10. **Edge cases:**
    - **A lab job:** never.
    - **An archived project:** no new site-visit jobs. An offline report for it waits under "Needs your attention" (the
      Stage 1 rule).
    - **A stage deleted after the job exists:** the job stays, and the coordinator can cancel it with a reason.
    - **No devices listed yet:** the board warns while the stage is "Coming up"; if it still happens, the checklist
      starts with free lines, and the plan screen says "No devices listed for this project yet — add them from the
      shared quotation."
    - **Before Site 1.3:** matching uses names and the per-project choice only.
    - **A template ticked "No visit n"** (Q1): its projects get no visit n and show "Visit 2: not for this template";
      their devices are installed with **Plan installation**.

### 6.12 A device's life: added, installed, moved, replaced, retired

- **Added.** A device is added in one of four ways:
  - **for a new fit-out:** when the project is created, every engineer gets a normal "List the devices for Nile Dental
    Center". Any engineer adds the devices from the quotation that the project's department or oversight shared with
    Installation, as **Planned**, each with its site needs (which drive site visit 1's checklist) and its expected
    delivery and install dates. The board counts fit-outs with no devices listed;
  - from an import (section 8);
  - **found on site** during a visit;
  - **Replaced by…**.

  Every way writes a dated history line.
- **Delivered.** When the goods arrive: **Delivered** (date), shown against the expected date.
- **Getting a fit-out's devices installed.** Each planned device is installed in exactly one of two ways, never both:
  - **site visit 2**, when Setup says it is an install visit (Q1): its job takes the project's planned and delivered
    devices that are not already on an installation job;
  - **Plan installation**, on the project's **By project** tab, the board or the Jobs home: an engineer or oversight
    ticks the planned or delivered devices to install (for example a CBCT that arrives after handover) and Roots makes
    one installation job for them. It needs no doctor's words, because it comes from the project, not a call; the
    doctor's requests can still be added. Made by an engineer, it starts as "Being checked by" him and the coordinator
    is told; made by oversight, it starts as New and the engineers are told. Devices already on an installation job or
    an install site visit cannot be ticked.

  Either way, it then goes through Check, Plan, Approval, Visit and the doctor's sign-off like every job.
- **Expected dates passed.** Each morning, Roots looks for planned devices whose expected delivery date has passed, and
  planned or delivered devices whose expected install date has passed, that are not on an installation job. It sends the
  engineers and the coordinator **one normal note per project** ("Nile Dental Center: 2 devices past their expected
  install date") and lists them on the board under **Expected dates passed**, with **Plan installation**. Each date is
  reported once; changing the expected date re-arms it.
- **Installed.** This happens on an install visit: an installation job or an install site visit (5.6, 6.11). The device
  is marked **Installed**, with the serial confirmed by a nameplate photo and the firmware, power protection, earthing
  and water source recorded. Then:
  - the status becomes In use and the install date is the visit's day (shown against the expected date);
  - every warranty that counts from installation starts (start = that day, end computed, a history line);
  - warranties that count from handover start from the day the doctor signs the hand-over (if the job is closed "not
    signed", they wait for a handover date to be filled in);
  - invoice- or delivery-based warranties keep their own dates, so a warranty half used before handover is visible at
    once.
- **Not installed.** A device marked Not installed on a finished installation stays Planned or Delivered, is taken off
  that job with its reason, and appears again under **Devices to install** and, once its date passes, **Expected dates
  passed**.
- **Not a stage.** A stage or a submission on any project never marks a device installed (5.19).
- **Needs activation.** A warranty that needs activation shows "Not activated" on the Warranties page until its
  activation date is filled.
- **Checked on site.** An imported device stays "Not checked on site yet" until an engineer taps **Details checked on
  site** during a visit at that clinic, or with a camera photo of the nameplate taken that day. A tap from the office
  records only "Checked (no visit)", and the device stays unchecked. Corrections are edits.
- **Moved** to another room or clinic. The history keeps both places, and warranties and service dates move with the
  device. For X-ray, OPG and CBCT a warning shows: "Moving X-ray equipment usually needs the agent to recalibrate it, may
  affect the warranty, and may need a new Ministry of Health licence."
- **Out of service / At the agent.** Requires a reason, and the status word shows on every card. Service reminders
  pause; warranty alerts continue. The coordinator is told.
- **Replaced.** **Replaced by…** opens Add device pre-filled. The old device becomes "Replaced by D-1102" and the new
  one links back. The old device's alerts stop, its warranties stay as history, and the change is listed on the board.
- **Removed (retired).** Requires a reason. Alerts stop, the history stays, and the change is listed on the board.
- **Wrong entries.** A wrong entry is **voided** by oversight with a reason, and duplicates are **merged**. Nothing is
  deleted, and signed visit reports keep showing the device as it was.

### 6.13 When something changed while the phone was offline

| Situation | What happens |
|---|---|
| The job was cancelled, or a colleague already finished it | The report and sign-off are kept: the visit becomes "Needs decision". The coordinator gets an urgent alert and chooses **Accept report** or **Keep cancelled**; the report stays either way. The engineer sees "Kept as history — the coordinator will look at it" |
| The visit was re-booked to someone else | The report is kept and goes to the coordinator to accept, because the sender was no longer booked |
| Two engineers finish the same visit | The first counts. The second arrives as a **Note after signature**, so nothing is lost |
| Someone else took the job before an offline plan arrived | "Needs your attention: Tarek is checking this job", with **Send it to him as a message** |
| A plan arrives while another version is waiting | Refused; it moves to "Needs your attention" with the text kept for editing |
| The sign-off text changed in an update | Accepted if it matches any listed statement version |
| The clinic was renamed, or a device's serial or an engineer's name was corrected | Accepted; the visit shows "Details changed since the doctor signed" |
| A device added offline has a serial already in Roots | Saved, and flagged "Possible duplicate of D-1043" for the coordinator |
| A device was voided or merged meanwhile | Its report line is kept, flagged, and pointed at the kept device |
| The project was archived (site visits) | Refused, as for all new work on archived projects; the item waits under "Needs your attention" |
| The clinic was switched off or merged | Accepted on the kept clinic; refused for a voided clinic with "This clinic was removed — ask the coordinator" |
| The engineer was moved out of Installation after the visit | For visits in the last 14 days, the report is still received and kept, and goes to the coordinator to accept |
| A Setup switch changed (for example Installation's Requests tool) | The signed report is accepted; site points are still sent |
| The sign-in expired | Sending pauses and resumes for the same person only (Site spec 10.2) |

Nothing that reaches "Needs your attention" is deleted unless the engineer discards it.

---

## 7. Warranties and service reminders

The builder's detail for this section (date functions, the morning job and its tests) is in 14.7.

### 7.1 Warranty data and date rules

- **Several warranties per device.** One row per warranty: the manufacturer's (through the agent), MK Roots', a service
  contract, an extension, or a replaced part's. Each has its own provider, basis, start, months, end, scope, terms,
  "Agent only", "Needs activation" with its activation date, and a reference.
- **End date.** Roots works it out: the day before the same date the given number of months later. When that month is
  shorter, Roots uses its last day, so a 1-month warranty starting 31 January runs to 27 February. The end can be typed
  instead, to match the certificate.
  - With both months and an end date, they must agree within one day; otherwise "Months and end date disagree".
  - An end before the start is refused.
  - A start more than one year in the future is refused.
- **Basis dates.** With basis install, handover, invoice, delivery or activation, the start follows that device date. When
  the device date changes, Roots at the same moment:
  - recomputes start and end;
  - writes a history line ("Warranty end moved from 14 Nov 2026 to 2 Dec 2026 because the install date changed");
  - lists the change on the board's **Recent warranty and service changes**.

  A changed end date re-arms the 30-day alert automatically.
- **Missing start.** If the basis date is empty, the warranty shows **Start date missing**. It is never guessed, and it
  never goes on the "ending" list. Instead it is counted on the board's Needs you as **Warranties with no start date**,
  and the import summary says how many it brought in, so the missing dates get filled and the 30-day alert can work.
- **Who may change warranty details.** Engineers can change them (they hold the papers). Every change of kind, scope,
  "Agent only", start, months, end or status is kept with old and new values, listed on the board, and shown with a tick
  on the next approval card for that device. Voiding a warranty is for oversight, with a reason.

### 7.2 Warranty words (computed, everywhere a device appears)

| Word | When |
|---|---|
| In warranty — 14 months left (green) | Active, with the end further away than the alert window (30 days) |
| Ends in 23 days (amber) | Inside the alert window |
| Ended on 12/03/2026 (red) | Ended |
| Start date missing (red) | The basis date is empty |
| Not activated (amber) | Needs activation, with no activation date |
| No warranty recorded (blue-grey) | No active warranty |

For an imported device not yet checked on site, every word carries "(from import, not checked)".

The **warranty snapshot** on a plan is the list of these words per device and warranty, worked out by Roots when the plan
is sent. Approval works it out again (6.5).

### 7.3 The 30-day warranty alert (exact rule)

- **When.** Every morning at 07:00 (a setting), once per day. If Roots was off at 07:00, it catches up once, for that
  day only, when it starts. This also runs on your test copy, so you see the alerts there before go-live.
- **Which warranties.** A warranty is due when all of these hold:
  - it is active (not voided);
  - its device is not voided and is Delivered, In use, Out of service or At the agent (not Planned, Removed or
    Replaced);
  - its end date is between today and 30 days from today;
  - Roots has not already alerted for that end date.
- **Grouped per clinic.** For each clinic, Roots makes one alert listing its due warranties, and sends one **urgent**
  notification to every engineer, the coordinator and you. A failure on one clinic never stops the others.

  Example: "Warranties ending within 30 days at Capital Dental: Planmeca OPG (11/11/2026), Melag autoclave (14/11/2026)".
- **Answering.** Any engineer, the coordinator or you answers on the Warranties page:
  - **Book a check before it ends** creates a warranty-check job with those devices and a **Check before** date: the
    day before the earliest warranty end among them. The plan's "Clinic fully working by" is pre-filled with it, the
    plan and the approval card warn when the visit date is later, and the board shows the job in red if it is not
    booked 7 days before that date.
  - **Reviewed — nothing to do** needs a reason. When an engineer gives it, you and the coordinator get a normal note
    with the reason.

  Answering clears the red banner for everyone.
- **Final reminder.** If the alert is still open 7 days (setting) before its earliest end, the coordinator gets **one**
  more urgent alert.
- **Auto-close.** An open alert closes by itself, with a note, when every device on it has moved out of the window: the
  end date was extended, the warranty was voided, or the device was removed, replaced or voided. (Each of those changes
  is on the board's recent changes, so it cannot be used quietly to silence an alert.) An alert whose warranties ended
  unanswered closes with "Ended — not answered", and the Warranties page shows that in red for 90 days. Nothing is sent
  on the end day.
- **Extensions.** An extended warranty (new end date) alerts again for the new date.

### 7.4 Service due (exact rule)

- **Interval.** It comes from the device's category (Setup) and can be changed per device. "No regular service" on a
  device that has a category interval needs a reason and is listed on the board.
- **Next date.** The last service (else the handover, else the install date) plus the interval. It is recomputed whenever
  one of those changes. A visit sets it directly from the engineer's date, which Roots pre-fills; a date more than two
  intervals away needs a reason and is listed on the board.
- **Daily check.** Each morning, devices that are In use, not voided, due within 14 days (setting) and not yet reminded
  for that date are grouped **per clinic**.
  - **As built (until you answer Q9):** each clinic gets **one normal reminder** to the engineers and the coordinator,
    listing its devices. The answers are **Make a service job**, **Skip this time** (with a reason; the next date moves
    on by one interval, and when an engineer skips, you and the coordinator are told) and **Already done** (with the
    date).
  - **If you say yes to Q9:** Roots makes the service job itself, titled "Service due — Capital Dental (3 devices)",
    marked "Can wait", and the engineers get a normal notification. If the clinic already has a service job that is
    still New, being checked or returned, the devices are added to it. A service job that is waiting for approval,
    approved or booked is **never** widened; a new job is made instead, so nobody's approval covers devices they did
    not see.
  - Either way, each due date reminds once, and the service job goes through the normal approval.
- **Repeating.** Each finished service visit sets a new next date, which re-arms the reminder. That is what makes the
  reminders periodic for the device's whole life.
- **Overdue.** A device whose date passed shows red "Service overdue by 9 days" on its card, the list and the board,
  with no repeated notifications.
- **Paused.** Out of service, at the agent, planned, delivered, removed and replaced devices are skipped.
- **Counters.** Autoclave cycles, compressor hours and X-ray exposures are recorded at visits and shown ("1,240 cycles
  since last service"). They send no alerts in 1.6, because Roots only learns them at a visit.

### 7.5 The Warranties & service page (exact rule)

- **Warranties.**
  - The windows "ending within 30 / 60 / 90 days", "ended in the last 90 days", "start date missing", "not activated"
    and "all active".
  - Voided warranties and devices that are voided, removed or replaced are left out.
  - Filters: kind and provider.
  - Each row carries its alert state: open, check booked (job), reviewed (reason, who).
- **Service.** Overdue, then due within 14 / 30 / 90 days, for In use devices.
- **Grouping.** Grouped by clinic, or by project through the device's project; devices with no project are under "No
  project".
- **Download.** The Excel (CSV) download has the same columns, shows Arabic correctly, and is made safe so that no cell
  can run as a formula when opened in Excel. Each download is recorded (who and which filter).

### 7.6 Other timed reminders

| Reminder | Rule |
|---|---|
| Job still New | 12 h after it became New (2 h when "Clinic stopped"), one urgent reminder to every engineer and the coordinator |
| Call passed to the coordinator | 12 h (2 h when "Clinic stopped"), one urgent reminder to the coordinator |
| Plan waiting for approval | 12 h (2 h when "Clinic stopped"), one urgent reminder to the coordinator and you, except the author, per plan version |
| Approved, not booked | 12 h (2 h when "Clinic stopped"), one urgent reminder to the coordinator. For "Clinic stopped", you also get a normal note that you can book as a stand-in |
| Today's visits | 07:00, one normal notification per booked engineer |
| Visit report missing | The morning after the booked date, if not started or reported, once to the booked engineers and the coordinator |
| Visit without sign-off (any unsigned visit, whatever the job's status) | The morning after, and again on day 6, a normal note to the engineers who went and the coordinator ("Sign later" closes after 7 days; then the next visit, a phone confirmation once allowed, or **Closed — not signed**) |
| Visits to reassign | The morning after a booked engineer became inactive or left Installation, once to the coordinator |
| Expected dates passed | Each morning, one normal note per project to the engineers and the coordinator, once per passed date (6.12) |
| Site visit 1 past its Visit by date; a warranty check not booked 7 days before Check before | Board only, in red |
| Site visits coming up | List only, no notification |

Each reminder fires once per waiting period. A reminder clears only its own earlier alert, never another alert on the
same job.

**Quiet hours and days off.** Timed reminders (the 12-hour and 2-hour ones and those above) and the morning warranty
and service alerts never ring between 20:00 and 08:00 (Setup), nor on a day that is not a working day (Friday by
default, from Site's settings). They wait for the next working morning: 08:00 for reminders, the morning check time
for the morning alerts. "Clinic stopped" reminders wait only for the night, not for a day off. Nothing is lost by
waiting: a warranty that entered its 30-day window on a Friday is still in it on Saturday morning. Alerts that a
person's own action causes (a new call, a plan sent, a booking, a decision) go at once, at any hour, because someone
is working then.

### 7.7 Imports never flood anyone

At import (8.5):
- Warranties already inside the alert window are grouped into alerts per clinic, created **quietly** (no banner). They
  still need an answer and still get the 7-day final reminder.
- Devices already due are marked as reminded, and no jobs are made.
- One normal summary goes to the engineers, the coordinator and you: "Imported 226 devices at 31 clinics: 7 warranties
  end within 30 days (5 clinics), 19 devices are overdue for service, 43 warranties have no start date and will not
  alert until it is filled in."
- The Warranties & service page then offers **Make service jobs for these 19**.

---

## 8. Bringing in old devices (import and manual entry)

The builder's detail for this section (the spreadsheet reader, the check and the undo) is in 14.8.

### 8.1 Who and where

- **Who.** Engineers, the coordinator and you can upload a spreadsheet, match its columns and run the check. Only the
  coordinator and you press **Import** and **Undo**. You provide the spreadsheets.
- **Where.** On a laptop: Clinics & devices → **Import**.
- **Order of work.** Try every real spreadsheet first on your test copy with a check only, fix the sheets, then import
  on the live system after go-live.

### 8.2 Step 1 — Upload

- **Accepted files.** Excel workbooks (`.xlsx`, Excel 2007 and later) and CSV files (comma, semicolon or tab), up to
  **10 MB**, **5,000 data rows** and **60 columns**. `.xlsx` is the safest choice, because it always keeps Arabic.
- **Arabic CSV files.** A CSV saved by Excel on an Arabic Windows ("CSV (Comma delimited)") is usually not UTF-8 but
  the Arabic Windows code page (Windows-1256), and would read as nonsense. Roots checks the file: if it is not valid
  UTF-8, it reads it as Arabic Windows and shows the first rows with the question "Does the Arabic read correctly?".
  **Yes** carries on; **No** shows "Please save the file as Excel Workbook (.xlsx), or as CSV UTF-8 (Save As → CSV
  UTF-8), and upload it again." Nothing is guessed silently.
- **Refused files, with plain messages:**
  - old `.xls`: "Save it as Excel Workbook (.xlsx) or CSV UTF-8 and upload again.";
  - macro files (`.xlsm`);
  - password-protected or encrypted files: "Save the file without a password."
- **Kept as evidence.** The file is stored first as an ordinary Installation paper, linked to the import. So backups, the
  cloud's virus scanner and the audit trail all cover it.
- **The reader** is built into Roots, with no extra programs. It reads text, numbers, dates and the results of formulas,
  notes merged cells, and refuses damaged or booby-trapped files.
- **The answer lists:**
  - the sheets, with a preview of the first 8 rows each;
  - a guessed header row: the first row with at least 3 filled cells, and it can be changed;
  - any saved layout with the same header row ("Matched your saved layout 'Old clinics 2024'").

### 8.3 Step 2 — Match columns

- **The fields.** Each spreadsheet column gets a drop-down of Roots fields, or **Ignore**:
  - clinic name, doctor, clinic phone, address, area, city, project name (optional; matched only among the projects
    linked to that row's clinic, and an unclear match asks you to choose);
  - category, brand, model, serial, room, supplied by, agent;
  - invoice number, invoice date, delivery date, install date, handover date, installed by;
  - manufacturer warranty start / months / end / basis / provider;
  - MK Roots warranty months / end;
  - service interval (months), last service date, next service date;
  - status, X-ray licence number and expiry, notes.
- **Suggestions** understand English and Arabic headers. For example:
  - "S/N", "SN", "Serial", "رقم السيريال", "الرقم التسلسلي" → serial;
  - "Clinic", "العيادة" → clinic;
  - "Doctor", "Dr", "الدكتور" → doctor;
  - "Install date", "تاريخ التركيب" → install date;
  - "Warranty", "الضمان" → warranty months;
  - "Model", "الموديل" → model;
  - "Brand", "الماركة", "الشركة" → brand.
- **Fixed values.** A field can take one value for every row (for example "Supplied by: MK Roots", or "Room:
  Operatory 1" for a one-chair clinic's sheet).
- **Columns the sheet does not have.** Old sheets often have no room, model or status column. The screen lists them
  ("Not in this sheet: room, status") with the value Roots will use (8.7) and a link to set a Fixed value instead.
- **Per column:**
  - **Same as the row above when empty** (fill-down), for clinic names written once above a block of devices or merged
    across cells;
  - a **value map** for categories, statuses and suppliers, e.g. "Chair", "unit", "كرسي" → Dental chair unit;
    "كمبروسر" → Compressor; "اوتوكلاف" → Autoclave; "بانوراما", "OPG" → Panoramic. Unknown words become "Other" with a
    warning.
- **Date order** is decided **per column from the data itself**:
  - if any value has a first part above 12, the column is day/month;
  - if any has a second part above 12, it is month/day;
  - conflicting evidence makes every ambiguous value in that column an error;
  - no evidence uses the default **Day/Month/Year (Egypt)**, with a column warning and three real converted examples to
    confirm.
- **Save this layout** stores the mapping under its header row, so the next sheet with the same columns maps itself.
- **Who did what.** Roots records who last changed the mapping and who ran the check. Changing the mapping after a check
  means the check must be run again.

### 8.4 Step 3 — Check (the dry run; nothing is saved)

The check reads every row with **the import rules of 8.7** (the same date, serial, warranty and duplicate rules as
manual entry, with defaults for fields old sheets lack) and saves nothing to the register; it only records the check
itself.

- **Conversions:**
  - Arabic-Indic (٠–٩) and Persian (۰–۹) digits become Western digits;
  - text is trimmed and spaces collapsed;
  - Excel's own date numbers are converted, including Excel's old leap-year quirk and the Mac date system;
  - "2 years", "24 months", "سنتين", "سنة", "18 شهر" become months;
  - dates in the future (other than warranty ends and next service dates) or before 1990 are errors.
- **Clinic matching:**
  - by clinic name and doctor, then by phone digits;
  - otherwise **New clinic**;
  - two possible matches give **Ambiguous — choose**.

  The check lists every new clinic with a drop-down **Same as an existing clinic…**, so "Capital Dental" and "Capital
  Dental Center" do not become two clinics. Every ambiguous clinic must be decided before import, and the decisions are
  stored.
- **Device matching** uses serial + brand, with case and spaces ignored. A blank or "unknown" serial never matches: it is
  always new and flagged.
- **Row results:**
  - **New device** (with a new or matched clinic);
  - **Already in Roots as D-1043.** It is only **filled where Roots is empty, never overwritten**, and each difference is
    listed, e.g. "Kept Roots value 01/03/2021; sheet says 03/01/2021";
  - **Duplicate inside this file** (rows 12 and 40);
  - **Error**, with a plain reason: "Row 17: install date '31/02/2023' is not a real date", "Row 88: warranty end is
    before its start", "Row 52: no clinic name";
  - **Skipped**: a blank row.

  Warnings: "Serial missing — saved as Serial unknown", "Room missing — saved as Other", "Status missing — saved as In
  use", "Model missing — fill it in when checked on site", "Warranty end computed from 24 months", "Arabic digits
  converted", "Excel date converted", "Dates in this column could be read either way; we used day/month", "Warranty
  start missing — it will not alert until filled in".
- **The result screen:** "New devices 214 · Already in Roots 12 (3 get extra details) · New clinics 31 · Duplicates in
  file 4 · Errors 7 · Warnings 40 · Warranties with no start date 43". There is a table filterable by result showing the
  values as Roots read them, and **Download the check (CSV)**, made safe for Excel, so you can fix the sheet in Excel and
  upload it again.
- **The stamp.** The check is stamped with the file, the sheet, the mapping and the clinic decisions. The import saves
  only exactly what was checked.

### 8.5 Step 4 — Import (coordinator or you)

- **The button** reads **Import 226 rows**. If there are problem rows, whoever imports must tick "Import the 214 good
  rows and leave the 11 problem rows out"; otherwise the import is refused until they are fixed.
- **Exactly once.** A double click or a retry imports exactly once.
- **Checked again at the last moment.** Roots re-reads the stored file and re-runs the check against the register as it
  is now. If any row's result differs from the check (for example, someone added the same serial meanwhile), the answer
  is "Something changed since the check. Run the check again." and nothing is written.
- **Otherwise it writes:**
  - clinics (flagged "check details");
  - devices (marked "Not checked on site yet");
  - warranties;
  - the empty fields it filled on matched devices, remembering both the old (empty) and the new value;
  - one history line per device, dated with the install date when known ("Imported from Old clinics 2024.xlsx,
    row 17");
  - the quiet alerts and service marks of 7.7.

  Then one activity row and the one summary notification.

### 8.6 Undo (coordinator or you; never a delete)

- **Undo this import** (with a reason and a fresh two-step code) **voids**:
  - the clinics, devices and warranties the import created that nobody has touched since (no job, visit, edit,
    verification, warranty change or note);
  - the open quiet alerts.
- **Filled fields.** It puts back an empty value it filled on a matched device **only if that field still holds the
  imported value**. A field someone has corrected since is kept and listed ("Kept: install date changed by Tarek on
  12/11"). Each field put back gets a history line.
- **Touched records** are listed and stay. The coordinator can tick a touched record to void it too, but never a device
  or clinic with an open job.
- **History.** The import history shows each import with its file (downloadable), who prepared, checked and imported
  it, when, totals and "Undone by … because …".

### 8.7 After the import, and manual entry

- **Imported devices** show **Not checked on site yet** until an engineer checks them at the clinic (6.12). The clinic
  list filters by it, so verification can be planned clinic by clinic.
- **Duplicates found later** are merged by the coordinator.
- **The same rules for both,** except for what is required:

  | Field | Manual entry (Add device) | Import |
  |---|---|---|
  | Clinic | Required | Required (a column, fill-down or a Fixed value); a row without one is an error |
  | Something that says what the device is | Category, brand and model all required | At least one of category, brand or model; a row with none is an error |
  | Category | Required | Missing or unknown → **Other**, with a warning |
  | Brand, model | Required | May be empty, with a warning |
  | Serial | Required, or tick "Serial unknown" | Missing → **Serial unknown**, with a warning |
  | Room | Required | Missing → **Other**, with a warning |
  | Status | Required | Missing → **In use**, with a warning |
  | Dates | Real days, not before 1990, not in the future (except expected delivery and install dates, warranty ends and next service dates) | The same |
  | Duplicates | The guard of 4.4 | The same, plus duplicates inside the file |

  A Fixed value (8.3) always wins over these defaults. Every imported device is "Not checked on site yet", so the
  defaults are corrected at the first visit; the clinic list can filter by them.

  Add device (5.13) works on a phone, on site and offline, with **Add another like this**.

### 8.8 What you do

1. Send one **anonymised** sample of each spreadsheet layout early (Q2). Only these reach the builder.
2. When 1.6 is on your test copy (on the laptop), run each real sheet up to the check, fix what it reports, and save
   the layouts. The real files stay on that test copy only; after your acceptance they are removed from it (a runbook
   line; this is your test copy, not the live system, so the "nothing is deleted" rule does not apply there).
3. After go-live, and only once the lawyer's written answer covers this data (12.1), import on the live system, sheet
   by sheet.
4. Watch the next morning's warranty and service lists, and the "Warranties with no start date" count on the board.

---

## 9. Notifications, reminders, Seen by and email

The builder's detail for this section (alert types, links and email categories) is in 14.9.

### 9.1 Rules

- **Nobody is told about what they cannot open.** Every notification goes through Roots' usual notification path, which
  drops anyone who could not open its link (ruling C11). The person who acted is never told about their own action.
- **Links** open the right place: for engineers and oversight, the job or the clinic in Installation (counted under
  Installation in the red menu count); for Reception, its Service calls tab; for the project's own department, its
  project's Stages tab.
- **Urgent** means ruling C7: a red banner until opened, an email even when the category is unticked, a sound and a red
  menu count. It is used only when someone must act now. You get urgent alerts only for plans to approve and warranty
  alerts. Routine services never ring as urgent.
- **Quiet hours.** Timed reminders and morning alerts, urgent or not, wait for the next working morning when they fall
  due at night (20:00–08:00) or on a day off; "Clinic stopped" reminders wait only for the night. Alerts caused by
  someone's action go at once (7.6).
- **One decision, one alert.** Each separate thing to decide on a job has its own alert: the plan to approve, the visit
  to book, a visit that could not happen, a request to move, a device left switched off, a part not available, a report
  that needs a decision. Dealing with one clears only that one; nothing else on the job is cleared by it. Opening the
  job page marks all your alerts for that job as opened.
- **Other departments' notifications** carry only their summary-view fields (3.3): never plans, prices, decline reasons
  or internal messages.
- **Grouping.** Several items sent together from a phone become one notification, as in Site 1.3. Morning alerts are one
  per clinic and kind, never one per device.

### 9.2 Who is told

| What happened | Who is told | Urgent? |
|---|---|---|
| New job from a call (coordinator or Reception) | Every engineer | Urgent |
| — the same, sent by Reception | The coordinator | Normal |
| Call typed by an engineer and passed to the coordinator (until Q11 is answered) | The coordinator | Urgent |
| Job opened by an engineer himself (only if you say yes to Q11) | The coordinator, with **Cancel** | Urgent |
| Passed call sent on by the coordinator | Every engineer | Urgent |
| Site visit created by Roots | Every engineer | Urgent |
| — and | The coordinator; the project's department heads ("Installation visit 1 is due") | Normal |
| Service due (one per clinic) | The engineers and the coordinator | Normal |
| Service job made by Roots (only if you say yes to Q9) | Every engineer | Normal |
| New fit-out project created | Every engineer: "List the devices for Nile Dental Center" | Normal |
| Installation job made with **Plan installation** | By an engineer: the coordinator. By oversight: every engineer | Normal |
| Expected delivery or install dates passed (one per project per morning) | The engineers and the coordinator | Normal |
| Papers shared with Installation (first time for a project) | Every engineer | Normal |
| Job taken | Banners for that new job cleared for everyone. The sender: "Tarek is checking J-87" | Normal |
| Job put back | Every engineer except the one putting it back | Urgent |
| Question asked in a job | The coordinator; the caller's department too when it is marked For the caller | Normal |
| Answer | The person who asked | Normal |
| Request added by the coordinator or Reception | Before approval: the checker. After approval: every engineer and whoever approved | Normal |
| Request added by the checking engineer during the check | Nobody (the plan answers it) | — |
| Plan sent | The coordinator and you, except the author | Urgent |
| Plan approved by you | The coordinator: "Book the visit: J-87" | Urgent |
| — and | The author and the sender | Normal |
| Plan approved and booked by the coordinator | The booked engineers: "Visit booked for you: Capital Dental, Thu 10:00" | Urgent |
| — and | The author and the sender ("tell the doctor") | Normal |
| Site-visit plan with "No approval needed" | The coordinator: "Book the visit" | Urgent |
| Second approver too late | Nobody (they see who decided) | — |
| Plan returned | The author (every engineer if the author is inactive) | Urgent |
| Plan declined | The author and the sender (the sender sees only "What to tell the doctor") | Normal |
| Visit booked or re-booked | Newly booked engineers | Urgent |
| — and | Removed engineers, the sender, the project's department heads (site visits) | Normal |
| Visit moved by the coordinator | The booked engineers, the sender, the project's department heads (site visits) | Normal |
| Visit booked, moved or cancelled by you (as a stand-in) | The coordinator, plus everyone listed in the rows above | Normal (the booked engineers' alert stays urgent) |
| An engineer asks to move a visit | The coordinator | Urgent |
| Could not do the visit | The coordinator | Urgent |
| Today's visits (07:00) | Each booked engineer | Normal |
| Visit report missing (next morning) | The booked engineers and the coordinator, once | Normal |
| A report that needs a decision (late, conflicting, from someone not booked or no longer in Installation, summary not matching, signer is a Roots user) | The coordinator | Urgent |
| Visit saved, job Done | The coordinator, the sender, the project's department heads (site visits) | Normal |
| Visit saved, Waiting for sign-off | The coordinator | Normal |
| Visit saved, Needs another visit | The coordinator (with "Sign-off missing" when the doctor did not sign) | Normal |
| Signature collected later, or an unsigned visit covered by a later visit's sign-off | The coordinator | Normal |
| Phone confirmation recorded (only once you allow it, Q6) | The engineers who went | Normal |
| Job closed as "Closed — not signed" | By the coordinator: you. By you: the coordinator. Also the engineers who went and the sender (status word only) | Normal |
| Device left switched off as unsafe | The coordinator | Urgent |
| Part used outside the approved plan | Whoever approved the plan | Normal |
| Site-visit points to fix | The project's department, through the ordinary Roots request (its existing urgent alert, 12 h reminder and Seen by). Clinic points: the coordinator, normal | As requests |
| Parts to order | Admin & Reception, through the ordinary Roots request | As requests |
| Part not available | The author and the coordinator | Urgent if "Clinic stopped", else normal |
| "Office to prepare" papers attached | The author | Normal |
| Warranty ending within 30 days (one per clinic per morning) | Every engineer, the coordinator, you | Urgent |
| Warranty alert answered "Reviewed", or service "Skip this time", by an engineer | The coordinator and you, with the reason | Normal |
| Warranty alert still open 7 days before the end | The coordinator, once | Urgent |
| Timed reminders | As listed in 7.6, held back during quiet hours and days off | Urgent, except your stand-in note, the sign-off reminders and "Expected dates passed", which are normal |
| Site stage started before Installation visit 1 (Site said "Save anyway") | Nobody; the board lists it | — |
| Import finished or undone | The engineers, the coordinator and you (not the person who did it) | Normal |
| An Installation setting changed | The other of you (coordinator or CEO) | Normal |
| A project's site visits switched off, a stage picked for one project, or a visit marked "Not needed" | The other of you | Normal |
| A photo removed from a signed visit | You | Normal |
| Installation tools or Service & warranty emails found switched off at start | The coordinator, once | Normal |
| Visits to reassign | The coordinator, once | Normal |
| Device or clinic edits, added devices, photos, verifications | Nobody: the history and the activity log only (warranty and service changes also appear on the board) | — |

### 9.3 Seen by (ruling C8)

- Jobs get **Seen by**, like requests: the sender, the coordinator and you see who opened the job, and the lead of the
  sending department if it has one.
- Installation has no lead, so engineers do not get the list, which is what C8 intends.
- Opening a project paper shared with Installation is recorded in that paper's own Seen by, as for every paper today.

### 9.4 Email

- **A new category,** **Service & warranty**, is added to Setup → Email, ticked by default. Warranty and service emails
  belong to it; job and visit emails count as requests; import and device emails count as updates.
- **Urgent alerts** are always emailed (C7).
- **Format.** Subjects read "Roots · …" or "Roots · Urgent: …", and links work through the cloud's sign-in gate. Emails
  go only to allowed company addresses (C5).
- **Depends on the cloud gate.** Engineers open these links on their phones outside the office, through the Cloudflare
  Access gate. The Stage 2–3 spec still says that gate admits only @mkroots.net addresses, while Roots accounts use
  @mk-roots.com (C5, I17). That must be corrected in the Stage 2–3 spec before the move; for Installation it is a go-live
  check (12.1).

---

## 10. Phones and weak signal

Engineers work inside clinics: basements, X-ray rooms with lead-lined walls, new buildings with no signal yet. A visit
report or a doctor's signature must never be lost or sent twice. Installation therefore uses **Site 1.3's offline
engine**, not a second one: saved first, sent second, never twice. The builder's detail is in 14.10.

### 10.1 What works with no signal, and what needs signal

This applies after Roots has been opened once with signal on that phone; what the phone shows offline is its copy from
the last time it had signal (10.4).

| Works offline | Needs signal |
|---|---|
| Open Roots and the **Jobs** home: your visits for the next 7 days, the jobs you are checking, and a short list of open jobs (number, clinic, status) | Taking a job (**I'll take this**) and putting it back: first one wins |
| The pages of those visits and jobs, with their clinics, devices, warranty and service words and last 5 history lines | Opening other jobs, clinics and devices in full |
| Searching every clinic and device by name, phone or serial (names and numbers only) | Approve, return, decline |
| Start visit with before photos | Booking, moving, cancelling visits |
| The whole visit report with photos, parts, results and next service dates, **with the doctor's sign-off** | Editing an existing device, clinic or warranty |
| **Sign later** and **Note after signature** | Device status changes, void, merge |
| Could not do the visit | Ticking parts Ordered or In hand, papers Ready |
| Site-visit checklists, including "Needs fixing" points | Answering warranty and service alerts |
| Add device with a nameplate photo; **Details checked on site** inside a visit; device notes | Import, Setup, the board |
| A new job (or a call passed to the coordinator); sending a plan for a job you are checking; questions and answers | Papers (download them before you leave) |

Offline, the "needs signal" buttons are greyed with "Needs signal — …".

### 10.2 How it keeps work safe

Everything is as in Site spec 10.2:
- **Saved on the phone first,** with its photos, before anything is sent.
- **Sent in order,** oldest first, whenever Roots is open.
- **Never twice.** Each item carries a one-time key, so a retry is recognised and not saved again.
- **Retries** at 5 s, 15 s, 1 min, 5 min and 15 min.
- **Expired sign-in.** Sending pauses when the sign-in expires and resumes only for the same person.
- **Nothing discarded silently.** "Needs your attention" items are never deleted automatically. A report and its
  signature always travel together, so a signature can never arrive without its report.
- **Times.** The phone's time is shown ("logged on site 11:20, phone time"); Roots' own clock is used for every rule,
  except the visit's real-world day, which is taken from the phone within a sensible window (6.7).

### 10.3 Photos on phones

- **Taking photos.** The phone's camera, or a gallery picker for a photo taken earlier; a gallery photo is marked **From
  gallery**. There is no live camera stream and no GPS, as the security policy requires.
- **Processing.** Photos are shrunk on the phone with Site 1.3's photo tool (about 300–500 KB each) with small
  thumbnails. The time the photo was taken is read first; then location data is removed.
- **Limits per item:** before 1–8, after 1–8, a check point 1–4, nameplate 0–2, a note or message 0–4.
- **Soft flags,** shown as warnings only:
  - "Taken outside the visit time" (more than 12 hours from the visit);
  - "Same photo already used in J-61";
  - "Received more than a day after the visit".

### 10.4 The offline copy on the phone

Each time the phone has signal, Roots refreshes a copy on the phone of what an engineer needs in a clinic:
- my visits for the next 7 days, each with the job, the doctor's requests, the plan and its lines, the clinic's contacts
  and its devices (details, warranty and service words, the last 5 history lines);
- the jobs I am checking, with the same detail;
- a short list of open jobs (number, clinic, kind, status) and the list of engineers, for "Who should go";
- a compact index of all clinics (name, doctor, area, phone) and devices (D-number, category, brand, model, serial, room,
  clinic), for search and Add device;
- the rules the phone needs: sign-off statements, categories, results, roles, units, minimum photos.

The copy is kept small (about 2 MB); above that it holds only the clinics of my jobs and visits. Thumbnails are fetched
when needed. **Papers (PDF manuals, warranty cards) are not copied to the phone in 1.6.** The papers list on a visit
says "Download before you leave".

### 10.5 Phones in practice

- **Layout.** Large touch targets, comfortable margins, and a sticky bottom bar with the one gold button that never
  covers a field or the title, even on a small phone.
- **Calling and maps.** Tap-to-call on clinic and agent phones; **Open map** opens the clinic's link in a new tab.
- **The sign-off screen** is full screen with no menu while the doctor holds the phone.
- **Arabic.** Arabic names and typed signatures read right to left inside their own box without flipping the layout.
- **iPhone.** The iPhone Home Screen tip and the request to keep Roots' storage work as in Site 1.3.
- **Storage.** Roots uses at most 250 MB (or half of what the phone allows), with a warning at 80%.
- **Signing out** with unsent items shows a warning listing them.
- **Before an engineer is switched off,** the coordinator checks that their phone shows "All sent" (a runbook line); a
  switched-off person's phone cannot send.

### 10.6 Before the cloud move (honest)

On the laptop today:
- Phones reach Roots **only on the office Wi-Fi**, over plain http, so Roots cannot open with no signal. Roots must be
  opened on the office Wi-Fi first.
- After that, everything in 10.1 is saved safely on the phone, but it waits there until the engineer is back on the
  office Wi-Fi with Roots open.
- A doctor's signature would arrive hours later, and you could approve only from the office.

This is the main reason Installation goes live **after** the cloud move (12.1). There it has https everywhere, the app
opens with no signal, and approvals work from anywhere.

### 10.7 Tested on real phones

- **Phones.** One Android phone with Chrome and one iPhone with Safari added to the Home Screen, on a **cloud test
  instance re-created for 1.6** (the Stage 2–3 test copy is removed 7 days after the move, so the installer makes a
  fresh one with demo data; it is removed again after acceptance; 14.10).
- **The script.** In airplane mode:
  1. do a job's report with 8 photos, 2 parts, a request added on site and an **Arabic doctor sign-off**;
  2. add a device with a nameplate photo;
  3. record a check site visit with 2 "Needs fixing" points and no sign-off, and an install visit with one device
     Installed, one Not installed and the doctor's hand-over sign-off;
  4. close the browser, then reopen it still offline, and open the Jobs home and a booked job;
  5. switch the signal on and watch every item arrive exactly once.
- **Variations:** the signal drops while photos are sending; the sign-in expires while offline; a colleague finishes the
  job meanwhile; the clinic is renamed in Roots meanwhile; a device is added on site; three days offline; two people on
  one phone; storage nearly full.
- **Recorded.** Each run records items created, items received, duplicates (must be 0) and lost items (must be 0).

---

## 11. What is reused from 1.2 and Site 1.3

**In plain words.** Installation is built almost entirely from pieces Roots already has or that Site 1.3 adds. The
existing urgent alerts, reminders, Seen by, typed signatures, Papers, photos and offline sending all work the same way
for Installation. A few pieces of 1.3 need small, listed changes so they can serve Installation too.

### 11.1 How it fits with what you already have

| Existing feature | What changes |
|---|---|
| Requests and Problems between departments | Unchanged. Installation jobs are separate. Site-visit findings and part orders **use** ordinary requests |
| Urgent alerts, 12 h reminders, Seen by (C4, C7, C8) | The same machinery, with new kinds of item (jobs, plans, bookings, visits, devices, alerts), one per decision |
| Typed signatures (C1) | The same drawing, from 1.3's shared signature module, used for the doctor's sign-off. Your own project signatures are unchanged |
| Papers (C10) | Device papers are ordinary papers, kept out of the usual Papers lists and shown in their own list. Project papers gain the **Shared with Installation** tick |
| Calls & visits | A **Make a service call** button on each row |
| Stages and the "Save 60%?" bar | Unchanged; a stage reaching 100% can create a site visit. Site sees a tag on the chosen stages, and, while visit 1 is not done, a warning with "Save anyway?" on the later stages (never a hold) |
| Delivered | One more warning: "Installation visit 2 not done yet". It warns and never blocks |
| Snags for us (1.3) | Shown on the Jobs home. **Plan a visit for this snag** creates a job linked to the snag; a visit that fixes it marks the snag fixed in the same step |
| Materials to order (1.3) | Not used. Parts go through an ordinary request (2.2) |
| Lab / case jobs | Never get site visits |
| Archived projects | No new site-visit or installation work on them; after-sales service on the clinic continues |
| Marketing photo requests to Installation | Unchanged; visit photos stay separate |
| Accounting | Nothing moves money in 1.6. Serials and item codes are kept for the ERP later (13) |
| Backups and virus scanning | Visit photos and import files are ordinary uploads, so they are covered |
| Two-step sign-in (1.5, live before Installation) | Installation adds its own risky actions to the "fresh code" list: void a device or clinic, merge clinics, undo an import, delete an Installation photo, and the three sign-off settings (who may sign besides the doctor, phone confirmation, who may close without sign-off) |
| The lawyer's PDPL question | Gains: doctors' names, phones and typed signatures, clinic addresses, clinic photos. Installation goes live on the cloud, and the real imports run there, only once the lawyer's written answer covers this data (12.1) |
| Installation's own projects (Stages, Papers, Submissions) | Kept for work that is not about devices at a clinic and for projects open at go-live; device work is always a job, so nothing is entered twice (5.19) |

### 11.2 1.2 pieces reused as they are

| Piece | Where | Used for |
|---|---|---|
| `route`, `q`, `tx`, `str`, `int`, `optDate`, `now`, `localDay`, `log` | `server.js` | Everything |
| `isOversight`, `canAccessDept`, `assertDept`, `requireAdmin`, `requireModule`, `deptMods` | `server.js:272-299` | Permissions |
| `liveProject` / `assertLive` | `server.js:429-430` | Site visits and installation jobs tied to a project |
| `notify` (`major`, `entity`, `deferEmail`), `readers`, `linkGate`, `canOpenLink`, `linkDept` | `server.js:330-373`, `1515-1544` | Every notification |
| `oversightIds`, `coordinatorIds`, `deptUserIds`, `actors` | `server.js:318-387`, `2045` | Recipients (`actors()` falls back to oversight when nobody is left) |
| `clearMajor` (R1) | `server.js:419` (now about 428) | Every decision, always for one decision's own entity (14.9) |
| `remindUnanswered` pattern and the sweep interval | `server.js:2000-2072` | `remindInst` |
| `item_views`, `recordView`, `withSeen`, `seenAudience` | `server.js:464`, `1560-1640` | Seen by on jobs |
| `validSig`, `typedSigOk`, `nameKey`, `cleanName` | `server.js:227-248` | The doctor's sign-off. `typedName()` is used only for a site engineer's own confirmation (Q6), because the doctor has no account |
| `checkFileUpload`, `saveUpload`, `fileHeaders`, `serveFile`, pieces uploads | `server.js:1284-1342`, `2701-2891` | Papers and import files |
| `clampUrgency` | `server.js:218` | Mapped to 1 / 3 / 5 |
| `getSet` / `putSet` | `server.js:479-480` | Installation settings (own route) |
| `queueEmail`, `EMAIL_CATS` | `server.js:1876-1931` | Email |
| `nameKey` matching | — | Clinic matching, stage-name matching, import, the signer-is-a-user check |
| Client: `api`, `VIEWS`/`ACT`/`FORM`, `modal`, `confirmModal`, `busyEditing`, `seenOf`, `seenLine`, `projectLink`, upload helpers | `core.js`, `format.js`, `requests.js`, `upload.js` | Every screen |

### 11.3 Site 1.3 pieces reused, and small changes to existing code

**From Site 1.3, reused:**
- the offline engine (`offline.js`, outbox, pack, status chip, `idem()` with `idem_keys`, `X-DentFlow-Batch` grouping);
- `photo.js` and the photo upload, thumbnail, scan and delete handlers;
- the shared signature module `public/js/sign-pad.js` (Site 17.1, 17.10);
- the 60 s scheduler with catch-up and the test-only job route;
- stage templates and `levels.template_item_id`;
- the `UNITS` list;
- Snags for us and the snag-fixed logic;
- the 03:30 cleanup job;
- the service worker `SHELL` list, which gains the new files.

**Changes to Site 1.3 code** (each surgical; Site's own tests, in particular `14-site-jobs`, `15-snags`,
`18-idempotency` and `19-site-photos`, stay green in every task that touches them: T0 for the test switch, T4 for
`idem`, T5 for the photo handlers and cleanup, T7 for the snag logic, T9 for stage templates and the Stages tab warning,
and T13 and T16 for the outbox):

1. **Photo handlers** take the table and the access check as parameters, so `site_photos` and `inst_photos` share them.
2. **Outbox photos.** Site's sender always posts photos to `POST /api/site/photos?project=…` and its IndexedDB `photos`
   store is keyed by `project_id`. 1.6 adds a per-item `photoPath` and a `clinic_id` field, with IndexedDB **version 2**
   and an upgrade that keeps every waiting 1.3 item. Photos also carry `source` and `exif_taken_at` (14.10).
3. **`idem(ctx, type, fn)`.** `fn` may return `{body, after}`; `after()` runs after COMMIT, so `deferEmail` mail
   functions inside an idempotent route are sent once, after the data is safe. A plain return keeps working.
4. **Batch grouping.** The `X-DentFlow-Batch` grouping map is keyed by an **entity scope** (`project:<id>` or
   `clinic:<id>`) instead of type + project, because Installation items have no project.
5. **Test switch.** 1.3 ties "scheduler off + test-only route" to `DENTFLOW_TEST=1` (Site 17.8, 17.10). But
   `DENTFLOW_TEST=1` is also your real-data test copy mode (`server.js:32`, `TEST_COPY`), so on that copy the morning
   jobs would never run. 1.6 moves "scheduler off + test route" to a separate **`DENTFLOW_QA=1`**, set only by the QA
   harness, for Site's jobs too. `TEST_COPY` keeps meaning only "no email, no backups". The QA harness sets both.
6. **Stage template edits.** If 1.4's `PATCH /api/stage-templates/:id` replaces the items by delete-and-insert, it is
   changed to keep the ids of unchanged lines (update in place, insert new, switch off removed). Installation also
   stores each chosen item's name, so matching survives either way (14.6.11).
7. **Snag fixed.** Site's snag-fixed logic (`POST /api/snags/:id/fixed`) is extracted into `markSnagFixed(snag, user,
   photo_ids, note)`, callable inside an existing transaction. The route keeps its behaviour.
8. **Re-queue after a rollback.** `offline.js` re-queues every "attention" item whose error was a 404 or an unknown
   route, once `/api/me` reports version 1.6 or later (4.9).
9. **Cleanup.** The 03:30 cleanup also removes the **files** of `inst_photos` still unattached after 30 days. Their
   rows are kept, with `deleted_at`, `deleted_by` NULL and `delete_reason` "Never attached (30 days)" (4.1, the second
   photo exception of 1.3). Site's own `site_photos` cleanup is unchanged.
10. **Stages tab warning before visit 1** (Q14 a). The 1.3 Stages tab reads `visit1_pending` from
    `/api/inst/project-tags`; on a stage listed after visit 1's stage, it shows "Installation visit 1 not done yet" and,
    when the progress goes from 0 to more, a `confirmModal` "Save anyway?". The save itself is never refused on the
    server. `afterProgress` records such a start (14.6.11).

**Changes to existing 1.2 code.** Each is surgical, with existing tests kept green:

1. **Progress writers.** `PATCH /api/levels/:id` (and every 1.3 progress writer) calls `afterProgress()` instead of
   `mktOnProgress()` directly. `afterProgress` wraps `instOnProgress` in its own try/catch (14.6.11).
2. **New projects.** `POST /api/projects` calls `instOnProjectCreated(p)` next to `mktOnProjectCreated`: the link row,
   the clinic, and the engineers' "List the devices" notification (4.4).
3. **`sendRequest(user, {from, to, title, details, urgency, project_id, tag}, {deferEmail, system})`** is extracted from
   `POST /api/requests` (`server.js:1384-1411`). The route keeps exactly its behaviour, pinned by the existing request
   tests. Installation calls it for parts orders and site-visit findings, with `deferEmail` inside its transactions.
   `system:true` (used only for site-visit findings inside a visit report) skips `requireModule(from,'requests')`, so a
   signed report is never refused because a tool was switched off.
4. **`fileAccess`** (`server.js:1261`) gains two rules:
   - a file with a live `inst_links` row is open to `canSeeJobFull` people (engineers and oversight); Reception keeps
     only its own uploads through the existing department branch (`server.js:1264`);
   - a project paper with a live `inst_shared_files` row is open to Installation engineers, and their opening is
     recorded in that paper's Seen by.
5. **`DELETE /api/files/:id`** (`server.js:1368`) refuses a file with a live `inst_links` row for everyone except the
   coordinator: 409 "This paper is attached to D-1043. Unlink it first, or ask the coordinator." A shared project paper
   can still be deleted by its owners; the share simply ends.
6. **A7 checks.** The "not attached anywhere" checks in submissions (`server.js:1146`) and request done files
   (`1428-1429`) also exclude files linked in `inst_links`.
7. **`deptUsage`** (`server.js:503`) counts `inst_jobs.from_department_id`.
8. **Alert and email registries.** `OPEN_TYPES` gains the entity types of 14.9. `SEEN_TYPES` and `openableIds` gain
   `inst_job`. `EMAIL_CATS` gains the types of 14.9. The default `email_types` gains `service`, and the Setup → Email
   save list (`setup.js:215`) gains `site_digest` and `service`, so a later save never drops them.
9. **Papers lists.** The workspace papers query (`server.js:980`, `PAPERS_DEPT_LIMIT`) and the company-wide `/api/papers`
   query (`PAPERS_ALL_LIMIT`) leave out files with a live `inst_links` row **in the SQL**, before the limit, so device
   papers never push the department's own papers out. "Clinic & device papers" uses its own paged route,
   `GET /api/inst/papers`.
10. **Signature drawing.** The doctor's sign-off uses 1.3's `sign-pad.js`. If it has no entry point that draws a given
    name with a given stamp line, one is added there, `(name, stamp)`; no second signature module is created. The C1
    and 1.3 subcontractor sign-off tests stay green.
11. **Stages tab and papers tab.** The 1.3 Stages tab renders the Installation tag (from `/api/inst/project-tags`) and,
    for oversight on a project with "No stage matched", the per-project visit control; the Delivered confirmation gains
    its warning. The project Papers tab gains the **Shared with Installation** tick.
12. **Counts.** The overview route gains the Installation tile counts, and the workspace route
    (`server.js:948-975`) gains the Jobs and Clinics & devices counts. The board serves the same numbers (5.16).
13. **Setup → Departments & tools** refuses to switch `inst_jobs` or `inst_register` on for a second department (400,
    "Jobs and Clinics & devices can be on in one department only").
14. **Installation renderer.** `dept.js` `viewDept` hands the `inst_jobs` and `inst_register` tabs to Installation's own
    renderer, which does not call `/api/departments/<id>/workspace` (14.5).

**New files:**
- `public/js/installation.js`: Jobs, the job page, plan, approval, booking, board, intake and Service calls.
- `public/js/inst-visit.js`: the visit report and sign-off.
- `public/js/inst-summary.js`: the sign-off summary builder, mirrored in `server.js` (14.6.8).
- `public/js/inst-register.js`: clinics, devices, warranties and service, the print view, Setup → Installation.
- `public/js/inst-import.js`: the import.
- `public/css/installation.css`, which includes `@media print`.

All are imported by `main.js` after `core.js`. The names are lower-case kebab-case, there are no inline handlers and no
new `style=""`, and the CSP is unchanged.

---

## 12. Release, build tasks and review focus

**In plain words.** Installation is built as soon as 1.3 and 1.4 are released, in small tasks that each come with their
own tests, on the development copy only. Demo data is made first, so every screen can be checked as it is built. Your
acceptance happens on your test copy, and it goes live on the cloud after two-step sign-in (1.5) has settled.

### 12.1 Release placement

**The chain, unchanged from the Site spec:**

| Version | Release |
|---|---|
| 1.2 | Finishing now |
| 1.3 | "Site" |
| 1.4 | The cloud-ready build, installed on the laptop and then moved to the cloud |
| 1.5 | Two-step sign-in |
| **1.6** | **"Installation"**, built from the released 1.4, brought up to date with 1.5 when it is released, and installed on the cloud |

The Stage 2–3 spec's version table needs no change for Installation.

**When 1.6 is installed.** On the cloud, once 1.5 has run 5 working days with no open blocker and the go-live checks
below are met. Neither the cloud move nor two-step sign-in waits for Installation.

**How long.** Building and testing T0–T18 takes roughly **4–6 weeks** from the day 1.4 is released, plus your
acceptance on the test copy. The move comes about 1–2 weeks after 1.4 is released and two-step at least 14 days after
the move (Stage 2–3 spec), so Installation is ready at about the time two-step has settled. This placement costs little
or no time unless two-step itself is late (Q8).

**Why this placement:**
- Installation depends on 1.3: stage templates, the offline engine, photos, idempotency, the scheduler and snags.
- Its field work needs https and Roots off the office Wi-Fi, so it must follow the move.
- The new personal data (doctors' names and phones, their typed signatures, clinic addresses and photos) reaches the
  internet-facing server only once two-step sign-in protects every account.
- The Site spec's version chain stays as it is.

**Alternatives you may choose (Q8):**
- **(a) After the move, before two-step:** Installation becomes 1.5 and two-step 1.6, which changes the Site spec's
  chain. Installation could go live no earlier than 7 days after the move, and two-step would wait until Installation
  has run 5 working days, so in practice two-step would be about 3–5 weeks late. Meanwhile the new personal data would
  sit behind only the Cloudflare email code and passwords.
- **(c) Before the move:** Installation becomes 1.4, the cloud build 1.5 and two-step 1.6. The move waits weeks for
  Installation, and field items wait for the office Wi-Fi until the move (10.6).

**Before the build starts:**
- 1.3 and 1.4 are released.
- You have approved this spec.
- The PDPL list for the lawyer has the new personal data above.
- Ideally your **anonymised** sample spreadsheets have arrived (Q2).

**Before go-live (go-live checks):**
- 1.5 has run 5 working days with no open blocker, and every engineer signs in with two-step on their own phone.
- **The lawyer's written answer covers the new personal data** (doctors' names, phones and typed signatures, clinic
  addresses and photos). Until it does, 1.6 is not installed on the cloud and no real import is run there; acceptance
  continues on your test copy on the laptop.
- **The cloud gate admits @mk-roots.com.** The Stage 2–3 spec still says the Cloudflare Access gate admits only
  @mkroots.net addresses, while Roots accounts use @mk-roots.com (C5, I17). This must be corrected in the Stage 2–3 spec
  before the move. At go-live it is checked again: an engineer, on a phone outside the office, receives the gate's code
  at their @mk-roots.com address and opens a job link from an email.
- Your acceptance on the test copy is signed (12.3).

**Go-live.** The cloud update mode of `install-on-cloud-server.sh` with a snapshot; the way back is `--rollback` to 1.5.
If go-live falls within 30 days of the move, the laptop rollback also needs the 1.6 program files on the laptop. Go-live
must show **BACKUP VERIFIED**, **RESULT: OK** and **ALL SAME** for every 1.5 table. The go-live runbook also changes
"Mona (Installation lead)" to member on the live system (3.1). The rollback runbook has the gate "every engineer's phone
shows All sent" and the lines of 4.9. The real imports follow go-live (8.8).

### 12.2 Build tasks

Each task is independently testable, with its own tests. The rules for every task:
- the development clone only, branch `installation-1.6` from the released 1.4, merged with the released 1.5 as soon as
  it exists (the 1.5 suite then runs in every later task);
- demo data only; the anonymised samples of Q2 are the only spreadsheets from you on the development copy, and they
  hold no real names, phones or addresses;
- test servers on `127.0.0.1:8099`, started with `DENTFLOW_QA=1` (and `DENTFLOW_TEST=1`);
- never ports 8080, 8090 or 8091, the live folder or live data.

QA files continue after Site's 21. The demo seed comes right after the permission wiring and grows with every task, so
every screen can be checked with data as it is built. The board has a skeleton from T6; each task adds its own board
lines with their own tests, and T12 completes the numbers, the Overview tile and the print view.

| # | Task | Done when (tests) |
|---|---|---|
| T0 | Set-up: branch, `APP_VERSION '1.6.0'` in `server.js`, `core.js` and `VERSION` (`check-assets.js`), the `DENTFLOW_QA` switch (11.3, 1.3 change 5). No version table is renumbered | `check-assets.js` passes; the released suite (1.4, then 1.5's once merged) still passes with the QA harness setting `DENTFLOW_QA=1`; on a copy started with only `DENTFLOW_TEST=1`, the scheduler runs and the test route answers 404 |
| T1 | Data model and migrations: the tables of 4.3, the seeds of 4.7 (flags; `inst_intake` on no department), the every-start fills, the tools and email checks with `restore-tools` and `restore-email`, `GET/PUT /api/inst/settings` with validation, logging and the other-oversight notification | `22-inst-register.mjs` (schema part): migrations run twice change nothing; bad setting values give 400 and save nothing; `PATCH /api/settings` cannot touch `inst_*`; a coordinator's change notifies the CEO with old → new; `inst_signer_roles`, `inst_phone_confirm` and `inst_close_unsigned_by` refused for the coordinator; the defaults are `["doctor"]`, 0 and `oversight`; no department has `inst_intake` after a fresh start. The skeleton of `31-inst-rollback.mjs` |
| T2 | Permission helpers (14.3), tool wiring (`ALL_MODULES`, `MODULE_INFO`, `TAB_ORDER`, the one-department rule in Setup), landing, the Installation renderer skeleton (14.5), the alert entity types and `OPEN_TYPES`, `SEEN_TYPES`, `EMAIL_CATS`, link forms | `29-inst-permissions.mjs` starts here and grows with each task; Installation lands on Jobs; Reception's landing tab is the same as on the released build, with and without `inst_intake` switched on; a second department with `inst_jobs` is refused in Setup; per-route tool checks (register routes 403 with only `inst_jobs` on) |
| T3 | Demo seed (`inst_demo_v1`): Mona **stays** "Installation lead" in the shared demo; two Installation members (Tarek and Hossam); Reception member Rania, with Service calls switched on for Reception **in the demo only** (so the Reception screens and tests have data); 4 clinics (one with Arabic names, one old clinic with no project); about 25 devices with sub-devices and some planned devices with expected dates; warranties ending in 12 and 40 days and one with no start date; devices due for service; one past visit with an Arabic doctor sign-off; a plan waiting for approval; a "Clinic stopped" job; Nile Dental Center linked with "MEP rough-in" at 90% and a shared quotation; a lab job; an archived project. Each later task adds its own demo rows | A fresh `--demo` start shows every screen built so far with data. The older suites that use the Installation lead (`03-matrix`, `04-workflow`, `seen-by`, `requests`, `verify-visibility`) stay green. A fixture inside `29-inst-permissions.mjs` demotes Mona to member with `withDb` and restores her, to prove `instPeople()` reaches every engineer with no lead |
| T4 | Register: clinics (with clinic events), devices, warranties (with voids), events, merge and void (signed rows untouched), papers (`inst_links`, the `fileAccess` and delete changes), shared project papers (`inst_shared_files`, the share route, the Papers tick), the summary-view route, search and lookup (limits), `westernDigits`, the project-reference rule, verify rules, the `>>> inst-schedule` block, 1.3's `idem` change. Screens 5.10–5.13, 5.19 | `22-inst-register.mjs`: duplicate guards (with Arabic digits), `base_updated_at` 409, every device and clinic event written with old → new, warranty end and recompute, voids keep rows with `voided_by`, linked-file delete refused, summary-view fields exactly as listed, an engineer POSTing a device with an Accounting project id gets 400 and `GET /api/inst/projects/:id` stays 403, verify from the office records `checked_no_visit` only, lookup refuses short queries and unknown `?clinic=` ids; `tests/unit/inst-schedule.test.mjs`; Site's `18-idempotency` stays green |
| T5 | Installation photos: `inst_photos`, Site's handlers generalised, the attach rules, `source` and EXIF time, once-only thumbnails, soft flags, the coordinator delete with its CEO note, the 30-day cleanup | Its own section in `24-inst-visits.mjs`, runnable before visits exist (device notes and nameplates): types, size, magic bytes, attach refusals, a second thumbnail → 409, delete keeps the row, an unattached photo's file removed after 30 days while its row stays with `delete_reason` "Never attached (30 days)"; Site's `19-site-photos` stays green. T6, T7 and T9 add their attachment cases |
| T6 | Jobs: intake (coordinator, Reception, engineer passing to the coordinator, `release`), **Plan installation**, asks (one rule, including the checker's "added during the check"), take and put back, questions with `audience`, plans with versions and snapshots (devices too), first-wins approval, **plan lines and answers applied to the live list only on approval**, changes that keep the approved plan, return and decline (first plan and change), the site-visit approval shortcut, logistics with job events, `sendRequest()` extraction and the parts order, cancel, close, **close-unsigned**, "same problem again", the 12 h / 2 h reminders (including approved-not-booked) with quiet hours, Seen by, the board skeleton. Screens 5.1–5.5, 5.8, 5.9 | `23-inst-jobs.mjs`, including **the approval race** (coordinator and CEO in parallel: one 200, one 409 naming the first, one set of notifications); the author refused; a CEO approval leaves the coordinator with exactly one unread urgent "Book the visit" and never books; a CEO booking notifies the coordinator; `devices_changed` → 409; the warranty-changed, warranty-edited and agent-only ticks; **a change version that is returned, declined or withdrawn leaves every `inst_job_lines` row and `plan_answer` exactly as approved, and an approved change applies its lines and answers in the same transaction**; declining a change keeps the job `scheduled` with its visit; with "Site visits need approval" off, a repair plan still waits for approval; an ask added after approval notifies the approver; Plan installation refuses a device already on an open install job (409) and needs no asks; close-unsigned only from `signoff_wait`, refused for the coordinator when set to `ceo`, and notifies the other oversight person; a reminder due at 21:00 or on a Friday is sent at the next working morning, a "Clinic stopped" one on a Friday morning; every allowed and refused move of 6.1; the existing request tests stay green |
| T7 | Visits: book, move, re-assign, ask to move, could not, start (booked only), report by kind (repairs and services; installs with Installed / Not installed and the release of not-installed devices; check site visits with no device rows), part (in or outside the plan), per-visit ask and alert effects, `visit_day`, visits counted only when done, late, unbooked and left-Installation arrivals (needs decision), snag fixed in the same transaction | `24-inst-visits.mjs`: report validation per kind (each missing item → 400, including an ask with no result and a part outside the plan with no reason; a check site visit carrying a device result or a service date → 400; an install row without its nameplate photo → 400); device updates and events; **a check site visit changes no device's service dates, status or verification**; warranties starting on install; a not-installed device released from the job and listed under Expected dates passed once its date passes; part warranties; service alerts closed; `visit_day` window and flag; a could-not visit leaves the approved visit count unchanged; an unbooked engineer's report → `needs_decision`; a snag-origin visit marked fixed marks the snag fixed (Site's `15-snags` stays green) |
| T8 | The doctor's sign-off: 1.3's signature module (with a `(name, stamp)` entry point if missing), the three statement kinds, the mirrored `signoffSummary()` (with checks and covered earlier visits), structural check, drift, signer roles and reasons (doctor only by default), the signer-is-a-user check, waiting for sign-off, sign later (7 days, went only), covering earlier unsigned visits, phone confirm (behind its setting), close-unsigned effects, sign-offs to check, the site-engineer confirmation (behind its setting). Screens 5.6–5.7 | `25-inst-signoff.mjs`: a bad PNG, a wrong size, an unknown statement, a statement of the wrong kind (a `visit` statement on an install) → 400, an old statement version accepted; with the default settings a `nurse_assistant` signer → 400 and phone-confirm → 403; an offline report that adds a device found on site, with the clinic renamed meanwhile, is **accepted** with drift recorded; a structurally different summary → `needs_decision`, nothing lost; a signer named like a Roots user → `needs_decision`; an Arabic name, a 300-character name; no-sign → `signoff_wait`, never `done`; a two-visit job whose first visit is unsigned is not `done` after a signed second visit unless that sign-off `covers` the first; sign later by someone who did not go → 403, after 7 days → 409; a signed install sets `handover_date` and starts handover-based warranties, and close-unsigned leaves them "Start date missing"; the report unchangeable after signing; the unit test comparing the two summary blocks; the C1 and 1.3 sub-signoff tests stay green |
| T9 | Site visits: stage choices with names, modes and "No visit n for this template", the Setup picker with preview, `inst_project_links` (clinic made, device prompt), `resolveVisitStage`, `afterProgress` / `instOnProgress` with the savepoint and try/catch, `due_by` (Visit by) and the early-creation switch, the Site warning on later stages and its record, the morning safety net, the lists (coming up, not found, finished before, no devices listed, Visit by passed, stages started before visit 1), the per-project choice rules, the checklist, findings → `sendRequest` (system mode), the stage tag, the Delivered warning. Screens 5.17–5.18 | `26-inst-site-visits.mjs`: not chosen → nothing; template match; name match; a template ticked "No visit 2" gets no visit 2 and no "No stage matched"; **after a template edit, visit 1 still matches by name**; per-project choice refused while a stage matches; **100 → 90 → 100 and parallel saves → exactly one job**; visit 1 gets `due_by` 3 working days later (skipping Friday); with the early switch on, visit 1 is created at 80% and still exactly once; an install site visit leaves out devices already on an install job; a Site save of a later stage from 0% while visit 1 is pending succeeds and is listed; a cancelled or declined one never re-created automatically, but can be planned by hand; lab, archived and visits-off excluded; visits-off needs a reason and notifies the CEO; nothing retroactive; the safety net only after `armed`; a failing site-visit creation never fails the stage save; findings become one request per department with `project_id` NULL, even with Installation's Requests tool off; Site sees only the tag fields |
| T10 | Warranties and service: `instMorning` (alerts with outcomes, final reminder, auto-close, service reminders or jobs, expected dates passed, today's visits, missing reports, unsigned visits, reassign), quiet hours and days off, `remindInst`, Check before on warranty-check jobs, the Warranties & service page and CSV (`csvCell`) | `27-inst-reminders.mjs` with backdated dates: one alert per clinic per morning, never twice for the same end date, again after an extension, the right recipients, answers clear the banner for everyone, an engineer's "Reviewed" notifies the coordinator and the CEO, the final reminder once, auto-close; a check booked from an alert carries `due_by`; service reminders once per due date; expected dates passed once per date and per project, re-armed by a new date, never for a device on an open install job; on a Friday the morning job sends nothing and Saturday's sends it once; with auto jobs on, a due device never joins a job that is awaiting approval, approved or scheduled; catch-up once for today; **a noise budget** (demo of about 40 clinics: no person gets the same alert twice, never one per device, no urgent alert for routine service); `tests/unit/inst-csv.test.mjs` (`=`, `+`, `-`, `@`, tab and carriage return) |
| T11 | Import: the `>>> inst-xlsx` reader and CSV (with the Windows-1256 check), mapping with synonyms, value maps, fill-down, fixed values and the import defaults of 8.7, per-column date order, saved layouts, check (who and when), commit with re-check, undo with compare-and-set, quiet alerts, the project-name rule. Screen 5.15 | `28-inst-import.mjs` and `tests/unit/inst-xlsx.test.mjs` (fixtures made inside the tests with `zlib.deflateRawSync` and a tiny zip writer: shared and inline strings, date styles, 1904 dates, the serial-60 bug, formulas with and without cached values, merged cells, Arabic headers and digits; a zip bomb, `DOCTYPE`, `.xls`, `.xlsm` and encrypted files refused): **the check writes nothing to the register**; a sheet with no room, model or status column checks with warnings and defaults, not errors; a row with no clinic, or with none of category, brand and model, is an error; a Windows-1256 Arabic CSV is detected and shown for confirmation, never read as UTF-8; commit once under 20 parallel requests; a stale token → 409; a mapping change after the check clears the token; never overwrite; undo voids untouched rows only, restores a filled field only if unchanged and lists the kept ones, and never voids a device with an open job |
| T12 | The board completed (top numbers, every Needs you line), the Overview tile, the print view (`GET /api/inst/print`). Screens 5.16, 5.20, 5.21 | `27-inst-reminders.mjs` and `29-inst-permissions.mjs` gain the board and print cases; browser checks for the board and the print view |
| T13 | Offline: the outbox kinds, the 1.3 outbox changes (IndexedDB version 2, `photoPath`, batch scope), the pack branch, the Installation renderer offline, conflict answers (6.13), "Needs signal" states, the re-queue after a rollback, the `SHELL` list | `30-inst-offline.mjs` (browser, DevTools offline), including a cold open of the Jobs tab and a booked job offline, and a 1.3 item waiting in IndexedDB version 1 that is still sent after the upgrade; Site's `18-idempotency` and `19-site-photos` stay green; the real-phone script (10.7) |
| T14 | Setup → Installation tab, the Email type and save list, the Papers lists and route, the Devices drawer tab | Browser checks for those screens; a Setup → Email save keeps `service` and `site_digest`; 250 device papers leave the department's own papers listed |
| T15 | Permissions matrix complete, and browser checks | `29-inst-permissions.mjs`: every new route × (engineer, second engineer, Reception with and without `inst_intake`, Site lead, Site engineer, Accounting, Marketing, coordinator, CEO); a tool switched off → 403; `linkGate` drops notifications for people who cannot open them; summary views contain only the listed fields; **as Reception: a linked quote → 403, a visit photo → 403, the thread leaves out internal messages, a declined call shows only "What to tell the doctor"**; Installation still gets 403 on `GET /api/projects/:id` for Site projects and can open only shared project papers; each urgent alert survives decisions on other entities (an unsafe-device alert survives a plan approval and the job closing). Browser checks for every role at 1440, 1280, 768, 390 and 360 px with zero console errors and zero CSP reports; a double tap on every action gives one write and one set of notifications |
| T16 | Rollback | `31-inst-rollback.mjs`: 1.6 migrates a 1.5 database; 1.5 starts on it and its full suite passes; deleting a file, a Calls row and a level on 1.5 works; a 1.5 Departments & tools save drops the tools and 1.6 offers to restore them; a 1.5 Setup → Email save drops `service` and 1.6 offers to restore it; a project created on 1.5 gets `armed_at` = its creation time; "Mark all read" clears Installation banners on 1.5; an item queued in 1.6, sent while 1.5 runs, is delivered exactly once after 1.6 returns; 1.6 starts again and passes; migrations twice change nothing. `dbcheck` includes `inst_photos` file names. (Until 1.5 is released, the same test runs against 1.4) |
| T17 | Documents: README, the Roots Guide (an Installation chapter with phone screenshots: the five steps, the sign-off, Add device, Warranties, and "How to import your spreadsheets" for you), UPDATE-HOW-TO, release notes, the go-live and rollback runbook lines (including the go-live checks of 12.1 and the removal of real spreadsheets from the test copy), the PDPL list, Installation's additions to two-step's fresh-code list | Reviewed |
| T18 | Full re-test on Node 24 (1.5 suite plus 22–31), real phones on the re-created test instance, rollback rehearsal, your acceptance on the test copy (one line per section 5–10), the go-live checks of 12.1, go-live, then the real imports on live (check first) | Acceptance criteria 12.3 |

### 12.3 Acceptance criteria

1. The 1.5 suite plus QA 22–31 and the new unit tests pass on a fresh demo copy on Node 24, with zero failures and zero
   server errors.
2. The browser checks pass for every role and width, with zero console errors and zero CSP reports.
3. The real-phone script passes on Android and iPhone, with zero duplicates and zero lost items.
4. The rollback test passes, and R1 is rehearsed on a copy set up like the cloud.
5. The coordinator and the CEO approving at the same moment gives exactly one decision and one set of notifications.
6. A site visit is created exactly once per project and visit number, only after the stage reaches 100% (or at 80%
   only if you switched that on, Q14), and never while the stages are "Not chosen yet". A check visit changes no
   device's service dates or status; an install visit installs each device once and records the hand-over.
7. Every warranty ending within 30 days alerts the engineers, the coordinator and the CEO once per end date, grouped per
   clinic, and each alert ends with a recorded answer. **On your test copy** (started as a test copy, not in QA mode), a
   warranty ending within 30 days alerts the next morning.
8. An import check writes nothing, an import happens once, and an undo deletes nothing and never overwrites a later
   correction.
9. Reception sees only its own calls, the clinic lookup and the ordinary requests sent to it; Site sees only the tag and
   its requests; Installation sees only the summary views and shared papers; every other department sees nothing. No
   file, photo or message outside those lists opens for them.
10. No job reaches Done unless **every** visit of it was signed by the doctor (or covered by the doctor's signature at a
    later visit), or confirmed in a way you allowed (a stand-in or a phone confirmation, Q6), or its "Solved by phone"
    plan was approved. With the default settings, only the doctor's signature counts.
11. A job whose doctor never signs ends as **Closed — not signed**, with a reason, closed only by whoever Setup allows
    (Q13); it never shows as Done and never stays on the board for ever.
12. Every planned device of a fit-out is installed by exactly one installation job or install site visit, and a passed
    expected date is reported once.
13. The go-live checks of 12.1 are met.
14. You have signed the acceptance checklist.

### 12.4 Review focus: the five biggest risks and the tests that pin them

| # | Risk | Why it matters | Tests that pin it |
|---|---|---|---|
| 1 | **The approval rule breaks**: two approvals, someone approving their own plan, the CEO's approval booking people the coordinator never assigned, a stale plan being approved, a job widened after approval, or approval skipped by the site-visit shortcut | It is your control over every trip and every spend | `23-inst-jobs.mjs`: parallel approve by the coordinator and the CEO → one 200, one 409 "Already approved by …", both banners for that plan cleared, one notification set; the author gets 403; a CEO approval never books a visit, an existing booking is kept, and the coordinator has exactly one unread "Book the visit"; approving a superseded version → 409; devices changed → 409; the warranty-changed, warranty-edited and agent-only ticks required; declining a change keeps the approved plan, and a change that is not approved never touches the live lines or answers; the shortcut applies to site visits only; `27-inst-reminders.mjs`: a service-due device never joins an approved job; `24-inst-visits.mjs`: a part outside the plan needs a reason and notifies the approver |
| 2 | **A site visit is missed, doubled or created early**: a renamed stage, an edited template, a slider bouncing, two routes writing progress, a burst at upgrade, nested transactions, a failure inside the trigger | A missed check means a floor box poured in the wrong place | `26-inst-site-visits.mjs`: not chosen → nothing; template, name and per-project matching; a template edit keeps matching; 100 → 90 → 100 and parallel saves → one job; a cancelled or declined one never re-created automatically; nothing retroactive; the safety net only after `armed`; "Visit stage not found" listed; the trigger inside a 1.3 stage save that is itself in a transaction (savepoint); a failing trigger never fails the stage save; Visit by set and shown; the early switch off by default; `24-inst-visits.mjs`: a check visit writes no device results or service dates |
| 3 | **Wrong warranty and service dates or noisy alerts**: invoice versus install basis, month ends, edits after an alert, imports, alerts per device, missing start dates | The whole point of I10–I13; too many alerts teach people to ignore them | `tests/unit/inst-schedule.test.mjs` (month-end, leap years, basis recompute); `27-inst-reminders.mjs` (once per end date, re-armed after an extension, auto-close, final reminder once, one per clinic, the noise budget, imports quiet with one summary, missing start counted on the board) |
| 4 | **Visibility leaks (C11)** through summary views, links, papers, photos, threads, notifications or self-granted project ids | Other departments must not see Installation's records, nor Installation theirs | `29-inst-permissions.mjs`: the full matrix; summary views compared field by field to 3.3; Reception file, photo and thread reads refused; `linkGate` drop; `fileAccess` for linked and shared files; check-point photos only for the project's department; a foreign project id → 400; tools off → 403; Installation still 403 on Site projects |
| 5 | **Lost, doubled, altered or missing evidence and data**: offline sign-offs, details changed meanwhile, late arrivals, a job counted Done without every visit signed, imports and undo, photos, rollback | A doctor's signature or a whole clinic's devices must never be lost, sent twice, overwritten or deleted, and "Done" must mean the doctor signed | `25-inst-signoff.mjs` (drift accepted, mismatch kept for a decision, lock, statement versions, sign later limits, doctor only by default, every visit signed or covered before Done, Closed — not signed never Done); `24-inst-visits.mjs` (photos once-only thumbnails, gallery marked, late flagged); `30-inst-offline.mjs` and the real-phone script (zero duplicates, zero lost); `28-inst-import.mjs` (check writes nothing, commit once, never overwrite, undo compare-and-set); `31-inst-rollback.mjs` (1.5 on the upgraded data, both Setup traps, the re-queue, `ON DELETE SET NULL` deletes) |

---

## 13. Out of scope

| Item | Where it goes |
|---|---|
| Prices, quotes, invoices to clinics, stock of spare parts, accounting entries for visits | ERP Phase 2. Serials and item codes are kept so devices can link to 1211 Medical devices inventory, parts to 1212 Spare parts, chargeable visits to 4113 Maintenance and service revenue, and transport to 5214 |
| "Approved by phone" for urgent jobs; the doctor's "How did we do?" rating or a call-back check of signatures; X-ray licence expiry alerts (the fields exist now); Reception seeing every open call | 1.6.1, if you want them (Q7, 2.2) |
| A hold that stops Site from starting later stages until Installation visit 1 is done | 1.6.1, if you choose Q14 (b) |
| Proof that the doctor personally signed (for example a code sent to the doctor's phone) | Later, if the call-back or rating is not enough |
| Automatic approval of jobs under a service contract | Later, if approvals become a bottleneck |
| Warranty claims tracking with agents (returned parts, credits) | Later; 1.6 records the old part's fate and the agent's ticket number |
| QR or barcode stickers on devices | Later |
| Usage counters (cycles, hours, exposures) driving reminders | Later; 1.6 records them |
| Calendar or Gantt views of visits | Later; 1.6 has a plain day list |
| Re-using visit photos in Marketing's library | Not planned; Marketing keeps its own photo requests |
| Arabic Installation screens | Later, with the other departments' Arabic work (names, signatures and imports already handle Arabic) |
| Offline copies of papers (manuals, warranty cards) | Later |
| Push notifications; sending while Roots is closed | Later, as in the Site spec |
| GPS on visits or photos | Not planned (the security policy switches location off) |
| Changes to Site's snag rules or "Materials to order" | Not needed; findings and parts go through ordinary requests, and a fixed snag is marked through Site's own logic |
| Splitting the server program into several files | Roadmap part 2, as in the Stage 1 spec |

---

## 14. Implementation notes (for the builder)

**In plain words.** This section holds the technical detail behind sections 3 and 5–10, so those sections can stay in
plain words. Its numbers follow theirs: 14.6.5 is the detail for 6.5, and so on (sections with nothing to add, such as
14.6.9 and 14.6.10, are left out). Line numbers refer to the 1.2 development copy; the builder re-checks them against
the released 1.4 and 1.5.

### 14.3 Who sees and does what

**Tools.** The new tool keys are added to `ALL_MODULES` (`server.js:492`), `MODULE_INFO` (`core.js:32-37`), `TAB_ORDER`
(`core.js:38`) and the `dept.js` `viewDept` branches with their counts. All of this goes **in the same commit**, because
a Setup save keeps only keys that are in both lists (`deptChanges`, `server.js:1757-1761`; `setup.js:232-237`).

| Key | Label | Description | Default on |
|---|---|---|---|
| `inst_jobs` | Jobs | Service, repair, installation, warranty-check and site-visit jobs: checks, plans for approval, visits and the doctor's sign-off | installation |
| `inst_register` | Clinics & devices | Clinics, devices, warranties, service due, histories, papers and the import of old devices | installation |
| `inst_intake` | Service calls | Pass a doctor's call to Installation and follow the calls your department sent | none, until you answer Q12 (then the coordinator switches it on for Admin & Reception) |

- **Seeding.** Seeded once (flag `inst_module_v1`) by `departments.key`, with the additive `addMod` helper pattern of
  `mkt_module_v1` (`server.js:521-526`). Nothing is removed.
- **One department.** `deptChanges` refuses (400) a save that would put `inst_jobs` or `inst_register` on a second
  department. If the data ever holds two (for example after a hand edit), `instHomeId()` takes the one with key
  `installation` and the board shows a warning.
- **Tab order.** 1.6's `TAB_ORDER` is 1.5's, with `inst_jobs` and `inst_register` inserted right after `site_today`, and
  `inst_intake` inserted right after `log`.
- **Landing.** `LANDING_ORDER` (`core.js:45`) is derived from `TAB_ORDER`. Installation then lands on Jobs. Reception's
  landing tab must stay what it is on 1.5 (for example, 1.3 switches `material_orders` on for Reception, Site 17.3),
  also once Service calls is switched on for it: because `inst_intake` is placed after `log`, it does not change; if it
  ever would, `LANDING_ORDER` gets an explicit order that keeps 1.5's result. T2 tests both.
- **Existing tools.** Installation keeps `levels`, papers, requests, problems, photos and Snags for us.

**Permission helpers** (in the Installation section of `server.js`, one place each):

| Helper | Rule |
|---|---|
| `instHomeId()` | The one active department that holds `inst_jobs` (key `installation` by default). Every link is built from it |
| `instPeople()` | Active users of `instHomeId()`, whatever their role. Every "all engineers" notification uses it; it never uses `deptHeads()`, which narrows to leads (`server.js:323`) |
| `hasTool(u, tool)` | `isOversight(u)`, or `u.department_id` holds `tool` (`inst_intake`: any department; `inst_jobs` and `inst_register`: only `instHomeId()`) |
| `instTool(u, tool)` | `hasTool`, or 403 with the standard tool message |
| `isEngineer(u, tool)` | `u.active` and `u.department_id === instHomeId()` and `hasTool(u, tool)`, where `tool` is the route group's tool (`inst_register` for register and import routes, `inst_jobs` for job, visit and site-visit routes) |
| `isRec(u, j?)` | `u.active`, not oversight, `hasTool(u,'inst_intake')`, and (for a job) `j.from_department_id === u.department_id`. Every Reception route checks it |
| `canSeeJobFull(u, j)` | `isOversight(u) \|\| isEngineer(u,'inst_jobs')` |
| `canSeeCall(u, j)` | Not `canSeeJobFull`, and `isRec(u, j)`. Gets only the 3.3 summary view |
| `canDecidePlan(u, plan)` | `isOversight(u) && u.id !== plan.author_id` |
| `canBook(u)` | `isOversight(u)`. Only the coordinator (`role='admin'`) is ever *asked* to book (`coordinatorIds()`, `server.js:2045`); when no coordinator is active, `actors()` falls back to the CEO |
| `canWorkVisit(u, v)` | `isOversight(u)`, or `isEngineer(u,'inst_jobs')` with a live `booked` row for `v` in `inst_visit_people` |
| `canSendLateReport(u, v)` | Accepted but routed to `needs_decision`: an engineer not booked on `v` (`not_booked`); or a user with a `booked` or `went` row on `v`, no longer in `instHomeId()`, while `v.planned_date ≥ today − 14` (`left_installation`) |
| `canSeeInstProject(u, p)` | Oversight; or `isEngineer(u, either tool)` and either `p` is live, not a lab job, in `inst_visit_departments` and has a link row (the 2.2 choice), or a device, job or visit references `p` through a validated `project_id` (4.1) |
| `canShareProjectFile(u, f, p)` | Oversight; or `canAccessDept(u, p.department_id)` and `fileAccess(u, f)`, with `f.kind='paper'` and `f.project_id = p.id` |
| `canSeeTag(u, p)` | `canAccessDept(u, p.department_id)` and `p.department_id` is in `inst_visit_departments` |

**Names.** Installation reads the allowed domains from the existing `email_domains` setting and never hard-codes
`@mk-roots.com`. Technical names (cookies, the `X-DentFlow` and `X-DentFlow-Batch` headers, file names, `DENTFLOW_TEST`,
`DENTFLOW_QA`) keep "dentflow" (ruling C12).

### 14.5 The screens

- **Look.** IBM Plex Sans and IBM Plex Sans Arabic, six type sizes, weights 400 and 600, Western digits; Lucide icons;
  44 px touch targets and 16 px side margins on phones; no sideways page scroll at 360, 390 or 1440 px. Doctor, clinic,
  device and person names sit in `<bdi>`; 300-character unbroken names wrap.
- **Installation renderer.** `viewDept` (`dept.js:87`) always fetches `/api/departments/<id>/workspace` first, which also
  loads up to 300 logs, the projects, 100 requests and 200 papers, and the Site service worker never caches `/api/*`
  (Site 17.9.2). So the `inst_jobs` and `inst_register` tabs get their own renderer in `installation.js`, which does not
  call `/workspace`: online it uses `GET /api/inst/home`, `/api/inst/jobs/:id` and the register routes; offline it reads
  the pack (14.10). The workspace call stays for the department's other tabs.
- **Signature preview** at least 240×80, enlarging on tap. The handwriting fonts are 1.2's Dancing Script (Latin) and
  Aref Ruqaa (Arabic).
- **Board and tile.** `GET /api/inst/board` and the overview route use one function for the top numbers. The Overview
  tile follows `seesOverview()` (`server.js:301`): the CEO sees it only with `ceo_overview='1'`.
- **Devices drawer tab** (5.19) is shown when `inst_register` is on.
- **Print view.** `GET /api/inst/print` returns the data; `installation.css` holds `@media print`.
- **Papers.** The workspace and `/api/papers` queries add `AND f.id NOT IN (SELECT file_id FROM inst_links WHERE
  unlinked_at IS NULL AND file_id IS NOT NULL)` before their limits; "Clinic & device papers" uses `GET /api/inst/papers`.
- **Service calls** is the `inst_intake` tab.

### 14.6 How the work flows

#### 14.6.1 Status codes and moves

| Code | Word |
|---|---|
| `new` | New — to check |
| `with_coordinator` | Passed to the coordinator |
| `checking` | Being checked by … |
| `awaiting_approval` | Waiting for approval (first plan only) |
| `returned` | Returned — see note (first plan only) |
| `approved` | Approved — to book |
| `scheduled` | Visit booked |
| `on_site` | On site since … |
| `signoff_wait` | Waiting for sign-off |
| `follow_up` | Needs another visit |
| `done` | Done — … |
| `closed_unsigned` | Closed — not signed (reason) |
| `declined` | Declined |
| `cancelled` | Cancelled |

| From | To |
|---|---|
| `new` | `checking` · `declined` · `cancelled` |
| `with_coordinator` | `new` (`release`) · `declined` · `cancelled` |
| `checking` | `new` · `awaiting_approval` · `approved` (site visit, `inst_visit_needs_approval=0`, 14.6.5) · `cancelled` |
| `awaiting_approval` | `approved` · `scheduled` (Approve and book) · `done` (approved `no_visit` plan) · `returned` · `declined` · `checking` (withdraw) · `cancelled` |
| `returned` | `awaiting_approval` · `cancelled` |
| `approved` | `scheduled` · `cancelled`. Changes (14.6.4) do not move it |
| `scheduled` | `scheduled` · `on_site` · `done` / `signoff_wait` / `follow_up` (report counting as the start) · `approved` (visit cancelled or could not) · `cancelled`. Changes do not move it |
| `on_site` | `done` · `signoff_wait` · `follow_up` · `approved` |
| `signoff_wait` | `done` (when every `done` visit counts as signed, 4.4: sign later; site confirmation or phone confirm only when allowed) · `follow_up` (oversight; the next visit's sign-off may `cover` the unsigned ones) · `closed_unsigned` (`close-unsigned`, Q13) |
| `follow_up` | `scheduled` · `done` / `signoff_wait` (`close`) · `cancelled`. Changes do not move it |
| `done`, `closed_unsigned`, `declined`, `cancelled` | Final |

**Visit:** `booked → on_site → done`; `booked → booked`; `booked | on_site → could_not`; `booked → cancelled`;
`needs_decision → done | cancelled`. A visit with `started_at` or `reported_at` set is never cancelled by a plan
decision or a job cancel.

**Device:** `planned → delivered → in_use`, `planned | delivered → in_use`, `in_use ↔ out_of_service`,
`in_use ↔ at_agent`, any → `removed`, any → `replaced` (with `replaced_by_id`).

#### 14.6.2 Intake

- A Reception sender sets `from_department_id`; `log_id` keeps the Calls & visits row.
- **Asks, one rule** (6.2 and `POST /api/inst/jobs/:id/asks`): oversight and the sending department, while the job is not
  final; the checking engineer (`taken_by`) while the job is `checking` or `returned` (`added_how='check'`); any
  engineer inside a visit report (`added_how='on_site'`). Asks are the doctor's own words, so they are written to
  `inst_job_lines` at once; only the plan's **answers** to them wait for approval (14.6.5).
- **Plan installation** (`POST /api/inst/projects/:id/plan-installation`, 4.8) inserts the job, its `inst_job_devices`
  rows and any asks in one `tx()`. The "not on an open install job" check (4.4) runs inside the transaction, so two
  people ticking the same device at once get one job and one 409.

#### 14.6.3 Taking and engineer-made jobs

- Take is a guarded `UPDATE inst_jobs SET status='checking', taken_by=?, taken_at=? WHERE id=? AND status='new'`; 0 rows
  → 409 naming the checker. Then `clearMajor('inst_job', id)`.
- An engineer's `POST /api/inst/jobs` follows `inst_engineer_new_jobs` (4.8): `with_coordinator` (urgent to the
  coordinator, entity `inst_job`) or `checking` taken by him (urgent to the coordinator with **Cancel**).

#### 14.6.4 Plans and changes

- `current_plan_id` is the newest version; `approved_plan_id` is the one that counts.
- A version sent while `approved_plan_id` is NULL is a **first plan**: it moves the job to `awaiting_approval`.
- A version sent while `approved_plan_id` is set is a **change**: the job's status does not move, and the tag "Plan
  change waiting for approval" shows. Visits run and reports are checked against `approved_plan_id`.
- A change is detected by comparing the new version with the approved plan's `devices_snapshot`, `lines_snapshot`,
  `cover`, `outcome`, `visit_date`, `visits_needed` and `fix_by`; pure logistics edits do not need a version.
- `inst_job_devices` rows are added or removed only in `new`, `with_coordinator`, `checking` or `returned`; later, the
  device list travels inside a new version and is applied when that version is approved.
- **Lines and answers work the same way.** Sending a version writes only the `inst_plans` row with its
  `lines_snapshot` and `asks_snapshot`; it never writes `inst_job_lines`. The plan form and the job page show the live
  lines (the approved plan) with the waiting version's differences beside them.

#### 14.6.5 Approval transaction

Inside one `tx()`:
1. `canDecidePlan`, then a guarded `UPDATE inst_plans SET status=?, decided_by=?, decided_at=? WHERE id=? AND
   status='sent'`. If no row changes: 409 naming who decided ("Already approved by Mohamed at 10:42."), or "The plan
   changed — reload." if a newer version exists.
2. **Devices.** The job's live `inst_job_devices` must equal `devices_snapshot`; otherwise 409 `{code:'devices_changed'}`
   (the approve is rolled back).
3. **Warranty snapshot.** Recomputed and compared; any difference needs `warranty_changed_ack`, otherwise 409
   `{code:'warranty_changed', changes:[…]}`.
4. **Warranty edits.** Any `warranty_changed` device event for a device in the plan, later than the latest `decided_at`
   of an approved plan that held that device (or than the device's creation), needs `warranty_edits_ack`, otherwise 409
   `{code:'warranty_edited', edits:[…]}`.
5. **Agent only.** If a device has an active `agent_only` manufacturer warranty and `cover` is not
   `agent_warranty_agent`, `agent_only_ack` is required in the same way.
6. **The job.** First plan: coordinator → `scheduled` (with `book`) or `approved`; CEO → `approved`; `no_visit` →
   `done`. Change: status unchanged. `approved_plan_id = plan.id`. For a change that moved the visit date while a visit
   is booked, the coordinator gets a normal "Move the visit to …?".
7. **Apply the version to the live list** (first plan or change), in the same transaction: devices as in 14.6.4; for
   each `lines_snapshot` line without a `line_id`, insert an `inst_job_lines` row with `plan_id = plan.id`; for each
   line with a `line_id`, update its quantity, unit, source and device if they differ (state, supplier and dates are
   logistics and stay); for each live tool, part or paper line that the version left out, set `state='not_needed'` with
   `state_note` "Removed by version n" (a part already `ordered` or `in_hand` keeps a job event saying so); for each
   `asks_snapshot` answer, set `plan_answer`, `plan_note` and `plan_id` on its `ask` line. Each change writes a job
   event.
8. **Alerts, in the R1 order.** `clearMajor('inst_plan', plan.id)` first (both approvers' banners and that plan's
   reminder), then notify. A CEO approval then sends the coordinator the urgent "Book the visit" with entity
   `['inst_book', plan.id]`. Nothing else on the job is cleared.
9. Activity log row and job event.

**Return** sets the version to `returned`; for a first plan the job becomes `returned`, for a change nothing else moves
and `current_plan_id` points back to `approved_plan_id`. The author is notified with entity `['inst_plan', plan.id]`.
**Decline** sets `declined`; for a first plan the job becomes `declined` (final), for a change nothing else moves.
`sender_note` is the only text the sender receives. **Return, decline, withdraw and supersede never write
`inst_job_lines` or `inst_job_devices`**: the live list stays exactly as the approved plan left it.

**Site-visit shortcut.** On `POST /api/inst/jobs/:id/plans` for a job with `kind='site_visit'`, no `approved_plan_id`
and `inst_visit_needs_approval=0`, the plan is stored with `status='approved'`, `approval_mode='not_needed'`,
`decided_by` NULL and `decision_note` "No approval needed (Setup, set by <who> on <date>)" (who and when from the
settings log); its lines are applied to the live list as in step 7; the job moves `checking → approved` with a job
event; the coordinator gets "Book the visit" (`inst_book`). Any other kind ignores the setting. Changing the setting is logged old → new and the other oversight
person is told (4.6).

#### 14.6.6 Booking

- `POST /api/inst/jobs/:id/visits` stores `plan_id = approved_plan_id`, then `clearMajor('inst_book', approved_plan_id)`.
  When `u.role === 'ceo'`, the coordinator (`coordinatorIds()`) gets a normal notification "Booked by the CEO (as a
  stand-in): J-87, Thu 10:00, Tarek", entity `['inst_visit', id]`, and likewise for a move or cancel through `PATCH` or
  `…/cancel`.
- The approved-not-booked reminder (7.6) uses `inst_book`; for urgency 5 its threshold is
  `inst_stopped_reminder_hours`, and the CEO gets a normal stand-in note.
- **Visits left** for a plan = `visits_needed` − the count of that plan's visits with `status='done'`; `could_not`,
  `cancelled` and kept-cancelled `needs_decision` visits are not counted.

#### 14.6.7 The report

- **Who.** `canWorkVisit`; otherwise `canSendLateReport` (stored, `needs_decision`); otherwise 403. A visit whose job is
  finished or cancelled gets `late=1` and `needs_decision` (`late`).
- **The visit's mode**, from the job: `check` when `kind='site_visit' AND site_mode='check'`; `install` when
  `kind='install'`, or `kind='site_visit' AND site_mode='install'`; otherwise `work`.
- **Validation** (400 naming the first missing item). For every mode: before photos ≥ `inst_photo_min_before` or
  `no_before_reason`; after photos ≥ `inst_photo_min_after`; an `inst_visit_asks` result for every ask with no earlier
  `done` result; `outside_reason` for every part with `in_plan=0`; an outcome allowed for the mode (4.4 `inst_visits`);
  `next_steps` for follow-up outcomes; the sign-off or `no_sign_reason`, with a statement of the mode's kind (`visit`,
  `site` or `handover`); `next_service_reason` for any `next_service_date` later than today + 2 × the interval. Then:
  - **`work`**: a result from `working`, `checked_ok`, `fixed`, `temporary`, `not_fixed`, `removed` for every live job
    device and every device added on site; a `next_service_date` for every device with `service_months` whose result
    is `working`, `checked_ok`, `fixed` or `temporary`; `agent_ticket` for `to_agent`.
  - **`install`**: for every live job device, `installed` (with `install_detail` holding a nameplate photo id attached
    by this report, the serial as read, firmware, power protection, earthing and water source, and a
    `next_service_date` when the device has `service_months`) or `not_installed` (with `not_installed_reason` and a
    note); outcome `installed` only with at least one `installed` row; `inst_visit_checks` optional.
  - **`check`**: an `inst_visit_checks` result for every generated checklist line (free lines optional); **no**
    `inst_visit_devices` rows and no `next_service_date` (either → 400 "A check visit records no device results"); the
    outcome is computed: `points_to_fix` when any line is `needs_fix`, else `checked_ok`.
- **`in_plan`** is 1 only when `job_line_id` names a part line of the approved plan's `lines_snapshot`.
- **`visit_day`.** `client_visit_day` is accepted when `planned_date − 1 ≤ d ≤ localDay()`; otherwise `localDay()` with
  `visit_day_flag=1`. `visit_day` feeds `last_service_date`, `install_date`, `handover_date`, warranty starts and
  `event_date`.
- **Effects, in one transaction** (for `needs_decision` the report is stored, and these effects run only when oversight
  accepts it, inside that decision's transaction):
  - visit `done`; covered earlier visits get `covered_by` (14.6.8); job `done` when the outcome is `fixed`,
    `installed`, `checked_ok` or `points_to_fix` **and** every `done` visit of the job then counts as signed (4.4);
    `signoff_wait` for those outcomes otherwise; `follow_up` for `temporary`, `waiting_parts`, `to_agent`, `not_fixed`
    and `more_work`;
  - devices, mode `work`: `last_service_date` (= `visit_day`), `next_service_date`, `last_counter`, firmware, and
    `serviced` / `repaired` / `part_replaced` / `checked` events; "Details checked on site" sets `verified_by`,
    `verified_at`, `verified_how='visit'`, `verified_visit_id`; `left_off_unsafe` (any mode) sets `out_of_service` and
    sends the coordinator an urgent alert with entity `['inst_device', id]`;
  - devices, mode `install`: each `installed` row sets `status='in_use'`, `install_date` = `visit_day`,
    `installed_by='mkroots'`, `installer_names` (the engineers who went), `serial`/`serial_key` from the nameplate
    reading when it differs (an `edited` event with old → new, and the duplicate guard as a flag, never a refusal),
    `firmware`, `power_protection`, `earthing_checked`, `water_source`, `next_service_date`, the verification fields,
    and an `installed` event; install-basis warranties start (7.1, `warranty_started` events). `handover_date` and
    handover-basis warranties are set when the hand-over is signed: in this transaction if the report carries a valid
    signature, else by Sign later (or, when allowed, the site confirmation or phone confirm), and never by
    `close-unsigned`. With outcome `installed`, each `not_installed` device gets a `not_installed` event and its
    `inst_job_devices` row released (4.4);
  - devices, mode `check`: no device column changes; one `site_checked` event per device with checklist lines;
  - part warranties from `part_warranty_months`; quick-picked plan part lines → `used`; parts with `in_plan=0` notify the
    plan's decider (normal);
  - `inst_visit_asks` rows; asks added on site become `inst_job_lines` (`added_how='on_site'`, `added_visit_id`);
  - open `service_due` alerts and service-job device lines for these devices closed as `already_done`;
  - site visits: `inst_visit_checks` and the findings through `sendRequest(…, {system:true, deferEmail})`;
  - snags: for `origin='snag'` and outcome `fixed`, `markSnagFixed(snag, reporter, after photo ids, work_done)`; if the
    snag is already closed or cancelled, a `late_fix` event as Site 10.3 does;
  - `clearMajor('inst_visit', v.id)` (booking, move and report-missing alerts for this visit).
- Notifications after COMMIT (`idem` `after`).

#### 14.6.8 The sign-off

- **The summary builder** `signoffSummary(report, display)` is one block, mirrored between
  `// INST-SUMMARY-START` / `// INST-SUMMARY-END` in `server.js` and `public/js/inst-summary.js`, with a unit test that
  compares the two blocks' text (the `NAME-KEY-START/END` pattern of `server.js:231-240`).
- **Canonical JSON** (keys sorted, no whitespace): `{v, job, visit, clinic, day, engineers, devices:[{ref, label,
  serial, result, note}], parts:[{part, qty, unit, in_plan}], asks:[{ref, text, result, note}], outcome,
  next_service:[{ref, date}], photos:{before, after, gallery}}`. `ref` is the D-number or the job-line id for known
  records, and the phone's `client_key` ("new-1") for a device or ask added on site; the D-number is never needed for a
  new device. Photo counts come from the report's own photo list, so a photo that fails to upload never affects it.
- **What the phone sends:** the report, the `display` values it used (clinic name, device labels, serials, D-numbers,
  engineer names, visit day) and the `summary` string it showed.
- **What the server does:**
  1. `summary_hash = sha256(summary)`, computed on the server (phones on plain http cannot hash).
  2. Rebuilds `signoffSummary(received report, received display)`. If it differs from `summary`, the report is stored and
     the visit goes to `needs_decision` (`summary_mismatch`); nothing is refused.
  3. Compares `display` with the register; differences go into `drift` ("clinic name: Capital Dental → Capital Dental
     Center"). Drift is never a refusal.
  4. Checks the signer: `cleanName(signer_name)` 2–120 characters; `signer_role` in `inst_signer_roles` (site-only roles
     only on site visits); `signer_reason` for any role but `doctor`; `validSig` + `typedSigOk`; the statement is one of
     `INST_SIGNOFF_STATEMENTS` for this kind. A bad PNG, size or statement is 400 (the phone checks these first). A
     `nameKey(signer_name)` equal to the `nameKey` of any active user's name → stored, `needs_decision`
     (`signer_is_user`); the phone refuses it before signing.
  5. `name_matches`: the soft `nameKey` check against the clinic's and the project's doctor.
  6. `checks`: `name_mismatch`, `not_doctor`, `signed_later`, `late_report` (received on a local day after
     `visit_day + 1`), `fast_report` (less than 15 minutes between start and report, by the phone's times) and `drift`.
     Any check puts the sign-off on the board's **Sign-offs to check**.
- **The record.** The stored `summary`, `summary_hash` and signer fields are the record. The PNG and its stamp line are
  for display only and are never compared.
- **Lock.** After a signature, no route updates the visit's rows; notes are job events. Merges never rewrite signed rows;
  reads resolve `merged_into`.
- **Sign later.** `POST /api/inst/visits/:id/signoff` by a user with a `went` row on the visit (or oversight), while
  `localDay() ≤ visit_day + 7`; the summary is rebuilt on the server from the stored report and stored display values;
  `signed_later=1`, `no_sign_reason` kept; the coordinator is notified (`inst_visit`); the job moves `signoff_wait →
  done` when this is its last visit.
- **Site engineer confirmation** (only when the CEO allowed `site_engineer`): an active user of the project's department,
  not in Installation and not the collector, confirms with `typedName()` from their own session;
  `site_confirm_user_id` is stored.
- **Phone confirm** fills `phone_confirm_name`, `phone_confirm_by`, `phone_confirm_at`, and moves `signoff_wait → done`.

#### 14.6.11 Site visits

- **Stored choice.** `inst_visit_stages` keeps, per visit, the chosen template items as `{id, name}` plus extra names.
  If a template edit gives an item a new id, the stored name still matches (rule 2).
- **`resolveVisitStage(project, n)`**, first match wins:
  1. a stage whose `levels.template_item_id` (Site 1.3) is one of the chosen item ids;
  2. a stage whose `nameKey(name)` equals the `nameKey` of a chosen item's stored name or of an extra name, the first by
     sort;
  3. `visitN_level_id`, if that stage still exists in the project.

  `PUT /api/inst/projects/:id/link` accepts `visitN_level_id` only when rules 1–2 find nothing.
- **The trigger.** Every route that writes `levels.progress` calls one shared helper afterwards,
  `afterProgress(level, project, prev, next, user)`: the 1.2 `PATCH /api/levels/:id` next to `mktOnProgress`
  (`server.js:1234`) and every 1.3 stage route that sets progress (the builder greps `UPDATE levels SET progress`). It
  calls `mktOnProgress` and then `instOnProgress`, the latter inside its own try/catch: on any error it rolls back to
  the savepoint, logs the error (console and an activity row `inst_site_visit_failed`) and returns; the stage save never
  fails because of it, and the 07:00 safety net creates the visit.
- **`instOnProgress`** acts when `prev < 100` and `next >= 100`, the stage resolves to visit n, visits are on for the
  project, the project is live and not a lab job, and **no job of any status exists for (project, n)** (so a cancelled or
  declined visit is never re-created automatically). It creates the clinic if needed, the job (kind `site_visit`, origin
  `site_visit`, `site_visit_no=n`, `level_id`, urgency 3, `created_by` NULL) and its devices (the clinic's devices of this
  project that are Planned or Delivered), inside `SAVEPOINT inst_sv … RELEASE`. The savepoint works whether or not the
  caller is already in a transaction; `tx()` is not re-entrant (`server.js:226`). The partial unique index makes a
  duplicate impossible: if the insert changes nothing, the savepoint is rolled back and nobody is notified.
- **Email.** Notifications use `deferEmail`. The helper returns the email function, and the caller sends it after its
  own COMMIT (immediately in the 1.2 PATCH route, which has no transaction).
- **Safety net.** For a stage at 100% whose `completed_at` (1.3; else `updated_at`) is on or after the later of
  `armed_at` and `inst_visit_stages_set_at`, with no job for (project, n), the 07:00 job runs the same creation.
- **Findings.** `sendRequest(…, {system:true})`, `project_id` NULL because a request may only link the sending
  department's project (`server.js:1392-1396`); the project name is in the title. `inst_visit_checks.request_id` keeps
  the link.
- **Before Site 1.3:** rules 2–3 only, and the same trigger runs in `PATCH /api/levels/:id`.

#### 14.6.12 Devices

- `POST /api/inst/devices/:id/verify` follows 4.8; without a qualifying visit or camera nameplate photo it writes a
  `checked_no_visit` event and leaves `verified_by` NULL.
- The board's "old devices not checked on site" counts `source='import' AND verified_by IS NULL`.

#### 14.6.13 Offline conflicts

- Late, unbooked and left-Installation reports: stored with `late=1` where the job moved on, `decision_reason` set,
  visit `needs_decision`, urgent `['inst_visit', id]` to the coordinator.
- Two reports for one visit: the first counts; the second is stored as a `note_after_signoff` job event with its photos.
- A plan arriving while another version is `sent`: 409, kept on the phone under "Needs your attention".

### 14.7 Warranties and service

- **Pure date functions.** `addMonths`, `warrantyEnd`, `warrantyWord`, `serviceNext`, `warrantyAlertDue`, `serviceDue`
  and `instReminderDue` live in a marked block `>>> inst-schedule` with unit tests (`tests/unit/inst-schedule.test.mjs`).
  They cover month-end clamping (`end = addMonths(start, months) − 1 day`), leap years, end before start, basis
  recompute, the 2 h / 12 h rule and the windows. They compare local `YYYY-MM-DD` strings.
- **One morning job.** `instMorning(now)` runs at `inst_morning_time` on Site 1.3's 60-second scheduler; it stores
  `inst_job_morning_last` and catches up once, for today only, after a restart. In order, each in its own try/catch:
  warranty alerts, final reminders and auto-close; service due; today's visits; missing reports; waiting for sign-off;
  visits to reassign; the site-visit safety net. No new timer.
- **The scheduler is off only under `DENTFLOW_QA=1`** (11.3, 1.3 change 5). On your test copy (`DENTFLOW_TEST=1` alone)
  it runs, so the morning alerts appear there.
- **Warranty alert SQL.** Due when `status='active'`, the device is not voided and its status is `delivered`, `in_use`,
  `out_of_service` or `at_agent`, `today ≤ end_date ≤ today + inst_warranty_alert_days`, and `alerted_for IS NOT
  end_date`. Per clinic, in one transaction: insert `inst_alerts` (`warranty_end`, `due_date` = the earliest end) and its
  items; run `UPDATE inst_warranties SET alerted_for=end_date WHERE id IN (…) AND alerted_for IS NOT end_date`; notify
  `instPeople()`, the coordinator and the CEO, `major`, entity `['inst_alert', id]`, link
  `#/dept/<instHomeId>/inst_register?view=warranties&alert=<id>`, `deferEmail`. The email goes after COMMIT. Each
  clinic has its own try/catch.
- **Answering** calls `clearMajor('inst_alert', id)`. An engineer's `reviewed` or `skip` sends the coordinator and the
  CEO a normal notification with the reason.
- **Service.** Due when `status='in_use'`, not voided, `next_service_date ≤ today + inst_service_lead_days` and
  `service_alerted_for IS NOT next_service_date`, grouped per clinic. With `inst_service_auto_jobs=0`: an
  `inst_alerts` row (`service_due`) and one normal notification. With `1`: devices join a service job of that clinic in
  `new`, `checking` or `returned` (job event, normal note to its checker); otherwise a new job (origin `service_due`,
  urgency 1, normal notification `['inst_job', id]`). `service_alerted_for = next_service_date` in the same transaction.
- **`GET /api/inst/due`** is plain SQL over the indexes `(status, end_date)` and `(next_service_date)`.
- **Hourly reminders.** `remindInst(now)` sits next to `remindUnanswered` in the existing sweep interval
  (`server.js:2069-2072`), with the same pattern: a pure due function, `clearMajor` of **the reminder's own entity**
  first, a guarded write of `remind_key` inside `tx()`, email after COMMIT, and a try/catch per job. Entities: job still
  New or passed → `inst_job`; plan waiting → `inst_plan`; approved not booked → `inst_book`.
- **Tests** drive them with `POST /api/test/site-jobs {job:'inst_morning'|'inst_remind', now}` (only with
  `DENTFLOW_QA=1`), `SWEEP_MS=150` and dates backdated through `withDb`.

### 14.8 Import

- **Reader** (`>>> inst-xlsx`, with unit tests). An `.xlsx` file is a zip of XML files. Roots reads the zip's central
  directory (at most 2,000 entries; zip64 refused) and inflates only the parts it needs with `node:zlib`
  `inflateRawSync`, with a `maxOutputLength` per entry and a total under 50 MB (zip bombs). Parts: `xl/workbook.xml` and
  its relationships (sheet names and the 1904 flag), `xl/sharedStrings.xml`, `xl/styles.xml` (which number formats are
  dates) and the chosen sheet. A minimal XML reader handles shared and inline strings, numbers, booleans and a formula's
  cached value; a formula without a cached value is a cell error. **Any part containing `<!DOCTYPE` is refused.** Merged
  cells are noted for fill-down. Encrypted files start with the old-Office header `D0 CF 11 E0`, not a zip header.
- **CSV.** A byte-order mark is removed; the delimiter (comma, semicolon or tab) is detected from the header row. The
  bytes are decoded with `new TextDecoder('utf-8', {fatal:true})`; if that throws, they are decoded as `windows-1256`
  (Node's full-ICU `TextDecoder`), the import is stored with `options.encoding='windows-1256'` and status `needs_confirm`,
  and the answer carries the first 8 rows for "Does the Arabic read correctly?" (8.2). **Yes** (`PATCH …
  {encoding_ok:true}`) moves it to `uploaded`; **No** sets it `refused` with the plain message of 8.2. The encoding is
  part of `preview_token`. Nothing is decoded any other way.
- **Check.** `POST …/check` uses `validateDevice` and `validateWarranty` in their **import mode** (the required fields
  and defaults of the 8.7 table: room `other`, status `in_use`, `serial_unknown=1`, category `other`, each with a
  warning; a Fixed value wins), `westernDigits` and `cleanName`; Excel serial
  dates with the 1900 leap-year bug at serial 60 and the 1904 system. It writes only `inst_import_rows` and the import's
  status. Project names are matched with `nameKey` only among projects linked to the row's matched clinic; two matches →
  "choose".
- **Token.** `preview_token = sha256(file sha256 + sheet + header row + mapping + options + clinic decisions + reader
  version)`. A `PATCH` after a check clears it and sets the status back to `mapped`.
- **Commit.** `Idempotency-Key` and the status guard `checked → imported`; inside one transaction the stored file is
  re-read and the check re-run; any row result that differs → 409 and nothing is written. `filled` stores
  `{field: {old, new}}`.
- **Undo**, in one transaction:
  - voids untouched created clinics, devices and warranties and open silent alerts;
  - for each filled field: `UPDATE inst_devices SET <field>=<old> WHERE id=? AND <field> IS <new>`; 0 rows → listed as
    kept ("Kept: changed by <who> on <date>", from the latest event); 1 row → an `edited` event with `source='import_undo'`;
  - `include_ids` applies the void guards: a device in an open job, or a clinic with a live device or open job, is kept
    with a message.
- **`csvCell(v)`**, shared by `due.csv` and `check.csv`: quote every cell, double inner quotes, and put `'` before a value
  starting with `=`, `+`, `-`, `@`, tab or carriage return. Files are UTF-8 with a BOM. Unit test:
  `tests/unit/inst-csv.test.mjs`. Each export writes an activity row (who, which filter).

### 14.9 Notifications and email

- **Entity types** (each added to `OPEN_TYPES`, `server.js:1545`, and to the client's opened-item handling, with rows
  rendered as `data-entity="<type>:<id>"`, `notifications.js:176`; otherwise opening answers 400 and the banner never
  clears):

  | Entity | Used for | Cleared (`clearMajor`) when |
  |---|---|---|
  | `inst_job:<job id>` | New job, passed call, put back, engineer-opened job; the job-still-New reminder | Taken, sent on, cancelled or declined |
  | `inst_plan:<plan id>` | Plan to approve (both approvers), plan returned (author), plan reminder | Decided, withdrawn or superseded |
  | `inst_book:<plan id>` | "Book the visit"; the approved-not-booked reminder | A visit is booked under that plan, or the job is cancelled |
  | `inst_visit:<visit id>` | Visit booked for you, ask to move, could not, needs decision, report missing, sign later | Moved or kept, decided, reported, signed |
  | `inst_device:<device id>` | Device left switched off as unsafe | The device is back In use, or oversight marks it handled |
  | `inst_line:<line id>` | Part not available | The line is in hand or not needed, a new version is approved, or the job is cancelled |
  | `inst_alert:<alert id>` | Warranty and service alerts | Answered or auto-closed |

- **Order (R1).** `clearMajor` is called only for the entity that was decided, and always **before** the next notify for
  that entity, as `remindUnanswered` does (`server.js:2056`).
- **Opening the job page** records "opened" for the viewer's unread rows of the job and of its plans, bookings, visits
  and lines, so their banners clear for that viewer only.
- **Links.** Engineers and oversight: `#/dept/<instHomeId>/inst_jobs?item=<job id>` or
  `#/dept/<instHomeId>/inst_register?…`, counted under Installation (`linkDept`). Reception:
  `#/dept/<their department id>/inst_intake?item=<job id>`. The project's department: `#/project/<id>/stages`. The
  `dept` and `project` branches of `linkGate` (`server.js:368`) and `canOpenLink` gate them; with one Installation
  department, every engineer passes. **No new `#/x` view is added**, because an unknown view is open to everyone
  (`server.js:372`).
- **Payloads to other departments.** Notifications and emails to Reception and Site are built by `callNoteText(job)` and
  `tagNoteText(visit)`, which read only the summary-view fields (status word, date and time, first names, "What to tell
  the doctor").
- **Grouping.** `X-DentFlow-Batch` grouping by entity scope (11.3, 1.3 change 4).
- **Seen by (C8).** `inst_job` is added to `SEEN_TYPES` on the server (`server.js:1566`) and in the client
  (`notifications.js:178`). `openableIds` gets a branch: oversight; `instHomeId()`; and, for a job with
  `from_department_id`, that department while it has `inst_intake`. The meta function is `instJobSeen(j) = {author:
  j.created_by, depts: [j.from_department_id, instHomeId()]}`. Rows are drawn with `seenOf()`.
- **Email.** `EMAIL_CATS` (`server.js:1876`) gains `inst_job`, `inst_visit` → `requests`; `inst_warranty`,
  `inst_service` → `service`; `inst_import`, `inst_device`, `inst_settings` → `updates`. The category `service` is
  labelled **Service & warranty**, appended once (4.7), ticked by default, with a checkbox in Setup → Email
  (`setup.js:76`) and in the save list (`setup.js:215`). Subjects use "Roots · …"; links use the Stage 1 `?go=` form.

### 14.10 Phones and weak signal

- **Outbox kinds:** `inst_job_new`, `inst_plan`, `inst_msg`, `inst_visit_start`, `inst_visit_report` (report and
  sign-off together), `inst_visit_signoff`, `inst_visit_note`, `inst_visit_could_not`, `inst_device_new`,
  `inst_device_verify` and `inst_device_note`.
- **Store.** IndexedDB `dentflow-offline`, **version 2** (11.3, 1.3 change 2): each item carries its `photoPath`
  (`/api/inst/photos?clinic=<id>&step=…&source=…`) and `clinic_id`; photos are stored as `ArrayBuffer` with `source` and
  `exif_taken_at`. The upgrade keeps every waiting 1.3 item. Photos go before the item that uses them, and each
  thumbnail right after its photo. A report sent while its start item is still waiting also counts as the start.
- **Never twice.** `Idempotency-Key` from `crypto.getRandomValues`; every Installation offline route goes through `idem()`.
- **Photos.** `<input type="file" accept="image/*" capture="environment">` sets `source=camera`; the gallery input sets
  `source=gallery`. No `getUserMedia`, no GPS. `photo.js` shrinks to 1600 px with 320 px thumbnails; EXIF
  `DateTimeOriginal` is read into `exif_taken_at` before the EXIF is stripped. `outside_window` = more than 12 hours from
  the visit; `received_late` = received on a local day after `visit_day + 1`.
- **Pack.** `GET /api/site/pack` gains a branch for `isEngineer(u,'inst_jobs')`: my visits for the next 7 days (job,
  asks, plan and lines, clinic contacts, devices with words and the last 5 events), the jobs I am checking, a short list
  of open jobs (id, number, clinic, kind, status word), the active engineers (id, name), a compact index of all clinics
  (id, name, doctor, area, phone) and devices (id, D-number, category, brand, model, serial, room, clinic), and the
  constants (statement versions, categories, results, roles, units, photo minimums). ETag-checked, about 2 MB; above
  that it holds only the clinics of my jobs and visits. Thumbnails go into Site's `df-thumbs` cache on demand.
- **Renderer offline.** The Installation renderer (14.5) reads the pack when offline; anything not in it shows "Needs
  signal".
- **Re-queue after a rollback** (4.9): items in state `attention` whose stored HTTP status was 404, or whose error was an
  unknown route, go back to `waiting` with the same item id and key once `/api/me` reports `version ≥ 1.5`.
- **Phones.** The sticky bar never covers a field or the title at 360×640. Storage cap `min(250 MB, 0.5 × quota)` with
  an 80% warning; the persistent-storage request as in Site 1.3.
- **Real-phone test instance** (10.7). The Stage 2–3 spec removes the cloud test copy 7 days after the move (P5 there),
  so T18 re-creates one with the installer's `--test-instance --reset` (as Stage 3 does) and removes it after
  acceptance.

---

## Review log (v1 → v2, 13 October 2026)

The review of v1 had three parts: whether the spec covers what you asked for (O), permissions and security (P), and
whether it can be built (F). Every Critical and Important finding was fixed. Minor findings were fixed too, because
each fix was small. Where a finding needed your decision, it became an open question with a recommended answer and a
safe default.

| # | Severity | Finding | How it was handled |
|---|---|---|---|
| O1 | Critical | "You" was defined as the coordinator | Header now says Owner: MK Roots (CEO). 1.5 defines You = the CEO and Coordinator = the admin role (Mohamed in the examples). 1.1–1.4, 2.2 and 2.3 were reread so "you" always means the CEO |
| O2 | Critical | Installation could not read the project details your brief names | I5 now uses your words. New Q10 asks which parts of a Site project Installation may read (recommended: the details text and the papers, read-only, with Seen by). Until you answer, a **Shared with Installation** tick shares papers one at a time (3.2, 3.3, 5.18, `inst_shared_files`, 11.3) |
| O3 | Important | "The doctor rang an engineer" misquoted you | Moved to Q11. Until you answer, an engineer's own call goes to the coordinator as **Passed to the coordinator**. A Setup switch (off) turns on the recommended way: the engineer opens it, and the coordinator gets an urgent alert and can cancel (6.3, 4.6, 4.8) |
| O4 | Important | The doctor's sign-off was weakened by stand-ins | Q6 now lists every possible stand-in. Default: the doctor, or a nurse or clinic manager with a reason; MK Roots staff and "Other" stay off, and only you can switch them on. New status **Waiting for sign-off**; Done needs a signature or the coordinator's phone confirmation (5.7, 6.1, 6.8) |
| O5 | Important | Late or on-site doctor's requests could be skipped | Every request needs a result at each visit, including ones added after approval. **+ The doctor asked for something else** added to the report and the summary. One rule for adding requests, used in 6.2 and 4.8 |
| O6 | Important | Per-project stage override and "visits off" bypassed your fixed stages | 2.2 row added. A stage can be picked for one project only when "No stage matched". Switching visits off or marking "Not needed" needs a reason, tells you and stays on the board. Q1 asks whether visits may ever be skipped |
| O7 | Important | Any engineer could do any visit | Only booked engineers start and report; anyone else's report is kept for the coordinator to accept. Listed in 2.2 (3.2, 6.7, 14.3) |
| O8 | Important | Service reminders became urgent automatic jobs | Automatic service jobs are off; one normal reminder per clinic with **Make a service job**. New Q9. Roots-made service jobs are never urgent (7.4, 9.2) |
| O9 | Important | A 12-month MK Roots warranty was pre-filled before you confirmed it | Default is now no suggestion until you answer Q4 (4.6, 5.13, 5.17) |
| O10 | Important | The "plain words" sections were full of code | The technical detail of sections 3 and 5–10 moved to the new section 14, numbered to match. Glossary gained Oversight, Summary view, Board, Tag, Shared with Installation and Waiting for sign-off. "How to read this" updated |
| O11 | Important | Nobody was prompted to list a new fit-out's devices | Roots makes the clinic when the project is created and asks the engineers to "List the devices". The board counts fit-outs with no devices, and warns in red when site visit 1 is coming up with none (6.12, 5.16) |
| O12 | Minor | "The admin" in your brief was interpreted silently | I3 now says "the Admin & Reception staff — please confirm", and Q12 asks |
| O13 | Minor | "Timeline" covered only history | Expected delivery and install dates on planned devices; "By project" and the print view show plan against actual |
| O14 | Minor | Your binding rules were settings only the coordinator could change | You can edit Setup → Installation too; every change is logged and the other of you is told. Before photos: minimum 1, skip only with a reason. Stand-in signers: you only |
| O15 | Minor | "Nothing is ever deleted" was not true for photos | 1.3 now states the photo exception |
| O16 | Minor | The Overview tile is hidden from the CEO by default | Said plainly in 1.3 and 5.20; the same numbers are always at the top of the board |
| O17 | Minor | "Clinic stopped" jobs could wait 12 h to be booked | 2-hour booking reminder; it also tells you that you can book as a stand-in |
| O18 | Minor | Warranties with no start date would never alert | Counted on the board's Needs you, in the import check and in the import summary |
| O19 | Minor | Day-in-the-life timing and names were unclear | Names introduced at the start of 1.2; "You open the red alert that came at 09:40"; "Mohamed (coordinator)" in examples |
| O20 | Minor | The cost to two-step sign-in was not stated | Stated in 2.2, Q8 and 12.1; Q8 offers "after two-step" as a real option |
| P1 | Critical | Reception could read quotes, visit photos and internal messages | `canSeeJobFull` / `canSeeCall` split; linked files and job photos only for engineers and oversight; Reception keeps only its own uploads; messages have an audience; Reception and Site notifications carry only summary fields; decline reasons stay internal ("What to tell the doctor" for the caller); tests in T15 |
| P2 | Important | Any project id could be attached to self-grant visibility | Project reference rule (4.1): only projects linked to the same clinic, one 400 message for all failures; only oversight and Roots create links; the import matches project names only within the clinic's linked projects. Archived linked projects stay allowed for old devices |
| P3 | Important | Jobs could be widened after approval | Due devices join only unapproved service jobs; plans freeze their device list and approval refuses "devices changed"; requests added after approval notify the approver and need results; "Visits approved: N" on the card, 1–5 visits |
| P4 | Important | The sign-off had no identity anchor | Site-engineer signing only with their own account and only if you allow it; a Roots user's name cannot sign; **Sign-offs to check** list; Sign later only by someone who went, within 7 days; role shown everywhere; the stored summary is the record; 2.2 says plainly what a typed name proves, with the call-back or rating as the real check (1.5.1) |
| P5 | Important | One alert entity per job cleared unrelated alerts | One entity per decision (job, plan, booking, visit, device, part line, alert); each decision and reminder clears only its own (9.1, 14.9) |
| P6 | Important | A plan change on a booked job had no safe path | The approved plan stays in force while a change waits; the job's status does not move; returning or declining a change affects only that version; only the first plan's decline ends the job; a started or reported visit is never cancelled by a decision |
| P7 | Important | "Site visits need approval" off had no defined path | Shortcut for site visits only, recorded as "No approval needed (Setup, set by … on …)"; the move is in 6.1; switching it logs and tells the other of you; tested that repairs still wait |
| P8 | Important | A doctor-signed offline report could be refused for good | Summary from the phone's own data; changed details are flagged, never refused; a mismatch goes to a decision; reports from people who left Installation accepted for 14 days; findings sent in a system mode that ignores tool switches |
| P9 | Important | Import undo could blank later corrections | Compare-and-set per field, a "kept" list, history lines for every restored field, void guards on extra records |
| P10 | Important | CSV exports could carry Excel formulas | `csvCell()` escaping with a unit test; every export recorded |
| P11 | Important | Photos were not tamper-evident | Camera or gallery recorded and shown; capture time read before stripping; late arrival flagged; thumbnail accepted once; only report photos count as before and after; deleting from a signed visit tells you; 2.2 says photos show good faith, not proof |
| P12 | Important | Engineers could quietly change data behind your checks | Every warranty detail change on the board and as a tick on the next approval; "Reviewed" or "Skip" by an engineer tells you and the coordinator; far-off next service dates and "no regular service" need a reason and are listed |
| P13 | Important | "Checked on site" could be ticked from the office | Needs a visit at that clinic or a camera nameplate photo that day; otherwise only "Checked (no visit)"; "(from import, not checked)" on warranty words, the snapshot and the approval card |
| P14 | Important | Link rows widened Installation's view of Site projects | Listed in 2.2 as your choice and asked in Q10(0); limited to live, non-lab fit-outs of the visit departments or projects with Installation records; the print route defined. Not narrowed further, because listing a new fit-out's devices (O11) needs it |
| P15 | Important | Gaps in the audit trail | Clinic history table; voided by and when on warranties; a job event per part or paper state change; old → new logged for project-link and settings changes; who mapped and checked an import; a mapping change clears the check |
| P16 | Minor | Any engineer could report someone else's visit | Same fix as O7; "reported by someone not booked" goes to the board |
| P17 | Minor | Parts outside the approved plan passed silently | Marked "in the plan" or "not in the plan" with a reason; on the job and the board; the approver is told |
| P18 | Minor | Reception's lookup could be walked through every clinic | At least 3 letters or 6 digits, at most 10 results, clinic ids only from a recent search or its own calls, rate limit; 1.4 and 12.3 reworded |
| P19 | Minor | Rollback gaps (email types, paper deletes, safety net) | Email start-up check and restore; Setup → Email save list fixed; runbook lines; rollback-era projects armed from their creation time; T16 |
| P20 | Minor | Tool checks were inconsistent | Engineer check uses each route's own tool; every Reception route checks Service calls; Jobs and Clinics & devices in one department only |
| P21 | Minor | Device papers would push department papers out of the list | Left out in the database query before the limit; own paged list |
| P22 | Minor | Visit 2 overwrote visit 1's request results; merges rewrote signed rows | Results per visit (`inst_visit_asks`); merges never rewrite signed rows |
| F1 | Critical | The summary check would lose signatures | Summary built only from phone data (new devices by phone key), stored as signed, structural check only, drift flagged, mismatch kept for a decision; mirrored code block with a unit test; T8 test with a device found on site and a renamed clinic |
| F2 | Important | The CEO's approval wiped the coordinator's new "Book the visit" | Clear before notify, per entity; tested that exactly one "Book the visit" remains |
| F3 | Important | Engineers outside the home department would get no alerts | Jobs and Clinics & devices limited to one department; Setup refuses a second |
| F4 | Important | Reception reached files and photos through `canSeeJob` | Same fix as P1 |
| F5 | Important | Papers list caps | Same fix as P21; T14 test with 250 device papers |
| F6 | Important | `DENTFLOW_TEST` is your real-data test copy | New `DENTFLOW_QA` switch for "scheduler off + test route", also for Site's jobs (listed as a 1.3 change); acceptance line that alerts run on your test copy |
| F7 | Important | Job screens could not open offline | Installation's own renderer without the workspace call; 10.1 narrowed to what the phone holds; pack extended; offline cold-open test |
| F8 | Important | Waiting phone items would be parked during a rollback | Runbook gate "All sent"; automatic re-queue once 1.5 is back; T16 test |
| F9 | Important | The visit's real day was undefined | `visit_day` from the phone within a window, else today and flagged; used for service, install, handover and history dates |
| F10 | Important | A second signature module would collide with 1.3 | Reuses 1.3's `sign-pad.js`; adds a `(name, stamp)` entry point only if missing |
| F11 | Important | Needed 1.3 code changes were not listed | 11.3 now lists nine changes to 1.3 code, with Site's tests named to stay green |
| F12 | Important | Template edits could break stage matching | Item names stored with ids and always used in matching; 1.4's template edit keeps ids; T9 test |
| F13 | Important | Service-due merges widened approved jobs | Same fix as P3 |
| F14 | Important | Snags stayed open after a fixing visit | The visit marks the snag fixed in the same step through Site's own logic |
| F15 | Important | Demoting Mona in the demo would break older tests | Mona stays lead in the demo; two members added; the no-lead case tested in a fixture; the live runbook step stays |
| F16 | Important | Tasks could not be tested on their own | Tasks renumbered T0–T18: demo seed early, photos with their own tests, the board grown per task and completed after the import |
| F17 | Minor | Reception's landing tab would change | New keys inserted so Reception's landing stays 1.4's; tested |
| F18 | Minor | A declined site visit blocked planning it again | The unique index and the hand-plan route leave out declined jobs too |
| F19 | Minor | State table gaps | Covered by P6 and P7; risk-1 test reworded |
| F20 | Minor | A Setup → Email save would drop "service" | Save list fixed; start-up check; runbook line |
| F21 | Minor | Missing columns | Possible-duplicate columns on devices; voided by and when on warranties |
| F22 | Minor | The cloud test instance would no longer exist | Re-created for 1.5 and removed after acceptance (10.7) |
| F23 | Minor | A failing trigger could fail a stage save | Wrapped in try/catch; the safety net creates the visit; tested |
| F24 | Minor | Arabic digits broke phone and serial matching | `westernDigits()` on every phone, serial and search input |
| F25 | Minor | Unattached photos were never cleaned up | Site's 30-day cleanup extended to Installation photos |

## Review log (v2 → v3, 13 October 2026)

The final pass over v2 found sixteen gaps. Each was fixed in the spec or turned into an open question with a
recommended answer and a safe default.

| # | Severity | Finding | How it was handled |
|---|---|---|---|
| R1 | Critical | Site visit 2 as the install contradicted itself: check visits had no device results, yet validation required them and wrote service dates onto devices not yet installed | Each site visit has a **mode** (`site_mode`: check or install), set in Setup per visit (6.11 step 1). The report has three kinds (5.6 table; 14.6.7 `work` / `install` / `check`). A check visit records the checklist only: no device rows, no service dates, no status change (a device row → 400). An install visit records Installed / Not installed per device with nameplate serial, firmware, power, earthing and water, starts install-based warranties, and uses the new **hand-over** statement; handover-based warranties start only when the hand-over is signed. Outcomes per mode (4.4, 6.11 step 7 table). Tests in T7, T8, 12.3 #6 |
| R2 | Important | Stand-ins and phone confirmation counted by default, against your binding answer I16 | Until Q6 is answered **only the doctor signs**: `inst_signer_roles` defaults to `["doctor"]` and `inst_phone_confirm` to 0, both CEO-only (4.6). Phone confirmation is now option (f) of Q6. 1.4 item 4, 2.2, 3.2, 5.7, 6.8 and 12.3 #10 reworded. Tests: a nurse signer → 400 and phone-confirm → 403 by default (T8) |
| R3 | Important | A job whose doctor never signs had no end | New final status **Closed — not signed** (`closed_unsigned`) from Waiting for sign-off, with a required reason and note (6.8 step 7, 14.6.1, `close-unsigned` route). Never Done; handover-based warranties do not start; listed 30 days on the board. New **Q13** asks who may use it (default: you or the coordinator; you are told when the coordinator closes one) |
| R4 | Important | Q6 did not say that site visits would almost always end unsigned | Q6 now asks separately whether a **check** visit needs the doctor's signature at all, and its "Without an answer" line states plainly that most check visits will end "Closed — not signed — doctor not on site" while the points to fix still reach Site at once (6.11 step 7) |
| R5 | Important | Q1 ignored the Site spec's "Short job (4 stages)" template | Q1 now asks about short jobs (recommended: visit 2 after "Finishing"), and Setup can tick **No visit n for this template**; such projects install with Plan installation (6.11 steps 1 and 10, T9) |
| R6 | Important | No timing safeguard for visit 1 before walls close | Visit 1 gets a **Visit by** date, 3 working days after its stage reached 100% (Setup), shown on the plan, approval card and board. Site sees a warning on its later stages ("Save anyway?"), never a hold. New **Q14** offers a warning, a hold (1.6.1) or creating visit 1 at 80% (a Setup switch, off). 2.2, 3.3, 5.18, 6.11 step 4, T9 |
| R7 | Important | Nothing turned a fit-out's planned devices into an install job; passed expected dates went unnoticed; the call form forced doctor's words on installs | **Plan installation** (project's By project tab, the board, the Jobs home) makes one install job from ticked planned or delivered devices, with no doctor's words required; a device can be on only one install job or install site visit. Each morning, **Expected dates passed** lists such devices once per date, with one normal note per project. The call form's install kind is for devices the doctor asks for. 1.1, 2.2, 5.8, 6.12, 9.2, 14.6.2, T6, T7, T10, 12.3 #12 |
| R8 | Important | Q12 offered only the Reception reading and widened C11 by default | Q12 now offers (a) you and the coordinator only (the literal reading; admin = the coordinator's role) and (b) also Admin & Reception. **Default (a)**: the Service calls tool is built but switched off for every department. I3, 1.5, 3.2, 3.3, 3.6 and the demo seed updated |
| R9 | Important | Q8 gave no build estimate or security trade-off, and 12.1 changed the Site spec's chain | Build estimate stated (about 4–6 weeks from 1.4). The default is now **(b) after two-step**: Installation is **1.6**, two-step stays 1.5, the Site spec's chain is unchanged. Option (a) states that two-step would be about 3–5 weeks late and that the new personal data would sit behind only the email code and passwords. Header, 2.2, Q8, 12.1, T0 |
| R10 | Important | Real spreadsheets on the development copy contradicted "demo data only" | Q2 asks for **anonymised** samples (real layout and headers, made-up names and phones); only these reach the development copy (12.2). Real files are checked only on your laptop test copy and removed after acceptance (8.8, T17 runbook line); real imports run on live only after go-live and the lawyer's answer |
| R11 | Minor | "The only deletion" was not true: the 30-day cleanup also removed photo rows | The cleanup now removes the **file only** and keeps the row (`delete_reason` "Never attached (30 days)"). 1.3 and 4.1 name both photo-file exceptions; no `inst_*` row is ever deleted (11.3 change 9, T5) |
| R12 | Important | Unapproved plan versions overwrote live lines and request answers | Sending a version writes only its snapshots. Lines and answers are applied to `inst_job_lines` **only on approval**, in the approval transaction (14.6.4, 14.6.5 step 7); return, decline, withdraw and supersede never touch the live list. Tested in T6 and 12.4 risk 1 |
| R13 | Minor | Import rules made sheets without room, model or status fail; Arabic Windows CSVs were read as nonsense | 8.7 now has a table of what is required for manual entry and for import, with defaults and warnings (room Other, status In use, Serial unknown, category Other); 8.3 lists missing columns with a Fixed value link. A CSV that is not UTF-8 is read as Windows-1256 and shown for confirmation, or refused with a plain message (8.2, 14.8, `needs_confirm` status in 4.4, T11) |
| R14 | Minor | Earlier unsigned visits of a multi-visit job were never chased; could-not visits and visits_needed were undefined | Every visit needs its own sign-off: unsigned visits are listed on the board, reminded the morning after and on day 6, and can be covered by the doctor's signature at a later visit (6.8 step 6, 6.9, 7.6). Only `done` visits count toward `visits_needed`; could-not and cancelled visits do not (14.6.6, T7) |
| R15 | Minor | Small inconsistencies (a)–(f) | (a) 9.2 row for a visit booked, moved or cancelled by you as a stand-in (14.6.6). (b) 1.4 item 4 includes "Solved by phone". (c) The gold button acts on the oldest "Clinic stopped" job first (5.1). (d) The checking engineer can add a request the doctor gives during the check call, marked "added during the check" (2.2, 3.2, 14.6.2). (e) A check made from a warranty alert carries **Check before** (the day before the earliest end; 2.2, 7.3, T10). (f) Timed reminders and morning alerts, urgent or not, wait for the next working morning outside 08:00–20:00 and on days off; "Clinic stopped" waits only for the night (1.5, 2.2, 7.6, 9.1, T6, T10) |
| R16 | Important | Dependencies on other specs were unstated | 12.1 go-live checks: (a) the Stage 2–3 spec's Cloudflare gate still names @mkroots.net and must be corrected to @mk-roots.com before the move, then re-checked from a phone at go-live (also 9.4); (b) 1.6 is not installed on the cloud, and no real import runs there, until the lawyer's written answer covers doctors' names, phones, typed signatures and clinic photos (11.1, 8.8); (c) when to use jobs and when Installation's own projects is stated: device work at a clinic is always a job, and a stage never marks a device installed (2.2, 3.6, 5.19) |