# Hiredlight design system (v2, Dec 2026)

Owner: Senior UX Designer. Built by: Senior Front-end Designer. Status: in use on every page.

## Direction
Look and feel of an established modern SaaS (think the calm, precise products people already trust):
white canvas, one crisp sans-serif, thin neutral borders, quiet shadows, one brand color used sparingly.
The orange "light" stays as the brand mark and accent; everything else is neutral so jobs and actions stand out.

## Audit of v1 (what changed and why)
| Area | v1 problem | v2 decision |
| --- | --- | --- |
| Type | Quirky display face read as a side project | Geist for everything, tight headline tracking |
| Home | Clever sentence hero, no nav, no product visual, no FAQ | Standard SaaS anatomy: nav, hero with product shot, proof strip, features, steps, pricing, FAQ, CTA, footer columns |
| Buttons | Pills everywhere, mixed weights | 8px radius, three variants (primary, secondary, ghost) + brand CTA |
| Surfaces | Paper background, heavy cards | White canvas, gray-50 sections, 1px borders, xs shadow |
| App | Big marketing headings inside the app | App header bar, compact page titles, dense list |
| Settings | Long single column | Section nav on the left, sections on the right |

## Tokens
| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| --bg | #ffffff | #0a0a0b | page |
| --subtle | #fafafa | #111113 | sections, wells |
| --surface | #ffffff | #151517 | cards, inputs |
| --hover | #f4f4f5 | #1c1c1f | hovers, chips |
| --line | #e4e4e7 | #27272a | borders |
| --ink | #09090b | #fafafa | text, primary button |
| --mute | #71717a | #a1a1aa | secondary text |
| --lamp | #ff5a1f | #ff5a1f | brand, scores, CTA |
| --lampInk | #c2410c | #ff8a5c | brand text |
| --lampSoft | #fff1ea | #2a140b | brand tint |

Type: Geist 400/500/600. Scale 12 / 13 / 14 / 16 (body) / 18 / 20 / 24 / 30 / 40 / 56–64 (hero).
Radius: 6 (small controls), 8 (buttons, inputs), 12 (cards), 16 (hero visual).
Shadow: xs `0 1px 2px rgb(0 0 0 / .05)` on cards; md `0 12px 32px rgb(0 0 0 / .12)` on popovers.
Spacing: 4px grid. Sections 96px apart on desktop, 64px on phones.

## Rules
- One primary action per screen. Brand orange only for the main CTA, the logo dot, scores and "new".
- Sentence case everywhere, no all-caps labels.
- Every page works at 360px wide, in dark mode, and with keyboard focus visible.
- The pricing numbers on the site always come from admin settings; the static HTML is a fallback.
