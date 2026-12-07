# Idea session, 7 Dec 2026: the signed-in page and Sorted as a job-seeker platform

From a voice call with Ahmed. Nothing below is built unless it says so.

## Built
- **Light / dark switch** on every page (sun/moon, top right). Follows the device until someone picks; the choice is remembered. (on `main`)
- **Signed-in page loads fast and never looks empty**: requests run together, the last list shows instantly, placeholder rows on first load, database index + faster row checks. (on `main`)
- **Editing picks is obvious** (this PR): the picks sit in a card, each pick is a highlighted, clickable word with a pencil that opens the editor at that field, and Edit picks is a real button with a hint underneath. Ahmed: "for me it's obvious that you can edit the picks... I don't think people will understand. Let's make it more obvious."

## Agreed later the same night, built in the job-tracker PR
Ahmed: "let's not do the cover letter and resume builder right now", yes to the rest:
- Jobs grouped by time (last 24 hours, earlier this week, earlier this month, older)
- Notes next to each job
- Board: saved → applied → interviewing → offer (hired and rejected folded below)
- Dot follow-up nudges (applied 7+ days ago)
- Weekly progress line

## Ideas, waiting for agreement
- **Sorted as a platform for job seekers** to "sort their things out" inside Sorted, not only get job emails.
- **Resume builder** (not now, Ahmed 7 Dec): "simple but intuitive".
- **Notes next to each job**: text boxes beside the jobs people are applying for.
- **Jobs grouped by time**: last 24 hours, last week, last month on the same page, separated, with colours so people get it at a glance (e.g. Dot's orange for the last 24 hours, softer for older).
- **Board of where each job stands**: saved → applied → interview → offer (Claude's suggestion; Ahmed: "that's a great idea").
- **Cover letter from the resume and the job post** (Claude's suggestion; not now, Ahmed 7 Dec).
- **Dot nudges**: e.g. "you applied to this one a week ago, want to follow up?" (Claude's suggestion).
- **Weekly progress line**: "you applied to 3 jobs this week" (Claude's suggestion).

## Process decisions
- After every idea session: commit everything and open a new PR with notes (now in `CLAUDE.md`).
- A high-level who's-doing-what log, on Ahmed's dashboard.
