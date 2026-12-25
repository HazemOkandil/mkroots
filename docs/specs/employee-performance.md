# Employee performance & KPIs (draft for management review)

## Access
The CEO and existing coordinator/admin can view all scorecards. The coordinator may grant the isolated Performance permission to up to three additional active existing employee accounts from the Performance screen; this does not change departmental or finance permissions. Those granted accounts see work counts and scores only: activity details and the activity history are shown to the coordinator and CEO alone, and a granted account cannot score the coordinator or CEO. Revoke by removing an account from the list. Other staff do not see the management reviews. No one may score themselves. Choose only trusted named executive accounts; disclose what the company records to employees and set appropriate retention and access policies before rollout.

## Monthly evidence
Filter by UTC calendar month and current department (inactive accounts retained). Employee profiles give counts of submissions, verified/returned submissions and verification rate, requests sent and resolved actions, problems reported and resolved actions, project sign-ons, progress updates, journal drafts and posting rate, calls/visits, uploaded media, reviews carried out and all recorded activity grouped by action. The individual timeline is paginated and includes the original recorded action/details and context. The record-count measures are a cohort of items created in the selected month with their **current** status, not an as-of historical report. Deleted records may remain only in the activity feed. Historical logs do not retroactively include mutations previously unlogged.

Existing meaningful action entries are reused; successful business writes on covered project, request, problem, log, accounting and marketing endpoints without a specific existing activity entry now produce a generic operation event (method and path, never request payload). Requests that fail validation/authorization are not counted. Business audit is best-effort for the generic events; some existing endpoints that respond directly or write no change are not equivalent to a completed task. No login time, personal browsing, notification reads, typing, screenshots or upload chunk counts are used for performance. Activity is not a performance grade.

## Review and reward
Management agrees measurable role-specific objectives, records the evidence and context (including blockers, workload, complexity, and employee feedback), then rates:
- Delivery vs agreed target: 30%
- Quality and accuracy: 30%
- Timeliness against deadlines: 25%
- Role-specific outcome (e.g. cost control, collaboration, client follow-up): 15%

Rating scale: 0 = not met, 70 = meets expectations, 100 = exceptional. Weighted score rounded to nearest integer. Unreviewed employees have no score. Save creates a dated, immutable revision with reviewer, targets, evidence, optional bonus recommendation (not payment), and a snapshot of the observed metrics. Scores and bonus notes require human judgment; no automated eligibility, payroll write, penalties or ranking. Do not treat reporting problems as poor performance or compare raw counts across unlike roles. Review with the employee and account for inaccessible work, leave and external blockers.

Suggested objective examples:
- Design: independently verified designs delivered on agreed dates; rework and quality.
- Site / installation: completed milestones and verified work against planned deadlines; quality and safety checks.
- Marketing: approved deliverables, publishing dates and agreed outcomes, not upload volume alone.
- Accounting: accuracy and verified entries, reconciliations, cost/budget controls.
- Sales / reception: agreed client follow-ups and outcomes, service quality and response times.
- Leads: team delivery, coaching, follow-through and blocker resolution.

This version provides suggested objectives and human-reviewed ratings; it does not automatically compute on-time performance or quality where no authoritative target, attribution, or deadline exists in the current ERP.

References: U.S. OPM, Developing Performance Standards (quantity, quality, timeliness, cost-effectiveness): https://www.opm.gov/policy-data-oversight/performance-management/reference-materials/articles/developing-performance-standards/ ; CIPD, Performance management (objectives, review and feedback): https://www.cipd.org/en/knowledge/factsheets/performance-factsheet

## Rollout and testing
Run `node tests/performance.test.cjs` on Node 22.13+ (in-memory HTTP dispatcher, temporary demo SQLite database). Back up the existing instance and validate on the Roots test copy before merging/deploying. Refresh the browser after deploying. Confirm CEO and three chosen accounts can see the screen, a regular member cannot; verify review history, filters, mobile layout and typed objective preservation. No live data or production files are changed by the draft PR.
