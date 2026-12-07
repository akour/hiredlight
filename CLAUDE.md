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
- The site deploys from `main` (Cloudflare Pages). A PR branch gets a preview at `<branch>.hiredlight.pages.dev`.
- Pushes to `supabase/**` run the "Sorted setup" workflow, which applies new files in `supabase/migrations`.
