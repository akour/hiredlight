# Sorted (sort3d.space)

Notes for Claude working in this repo. Ahmed Akour owns the product and makes the calls.

## Working rules
- **After every idea session or call** (Ahmed talking through ideas, voice or text): commit everything on a new branch
  and open a new pull request with notes. The notes list what was built, and every idea discussed but not built,
  in Ahmed's words where possible. Ideas also go in `docs/ideas/<date>-<topic>.md` so they stay in the repo.
- **Idea sessions are talk, not build.** Ideas from a session wait until Ahmed agrees on them. Build only what he
  clearly asked for.
- **Don't ship anything that might be broken.** Test first (Playwright for pages, `npm test` for the engine).
  When unsure, leave it in the PR and say what's uncertain.
- **Once Ahmed agrees to build something, build it, test it and merge it.** No "try the preview first" step
  (Ahmed, 7 Dec). Still stop and say so if testing leaves something uncertain.
- **One PR per feature or big change**, with a short note on what changed and why, so each has a record and can be
  undone on its own. Tiny fixes (a typo, a colour) can go straight to `main` or be bundled into one PR.
- The site deploys from `main` (Cloudflare Pages). A PR branch gets a preview at `<branch>.hiredlight.pages.dev`.
- Pushes to `supabase/**` run the "Sorted setup" workflow, which applies new files in `supabase/migrations`.

## Team log
Ahmed's Sorted Studio tracker: https://claude.ai/artifact/A6ok1iRqfJv8Un6anBqDH5 (a Data dashboard).
After any piece of work, add one short row per thing done to the JSON file behind its `datasets/activity` source,
newest first: `{date: "YYYY-MM-DD" (Amman), who: role (Product lead, Architect, Backend, Frontend, Design, QA, Launch & growth),
project: "Sorted", what: one plain sentence, status: "done" | "in progress" | "waiting on Ahmed", link}`.
Upload it as a new asset and point `datasets/activity` at the new blob url with a fresh `updated` stamp.
Anything that needs Ahmed (a PR to merge, a decision) is "waiting on Ahmed" until it's resolved. Keep it high level.
