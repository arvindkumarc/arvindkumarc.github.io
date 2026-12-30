---
layout: lab
title: "LGTM Bait"
date: 2026-12-28
summary: "A five minute browser game testing whether reassuring PR claims make you approve more buggy code."
permalink: /lab/lgtm-bait/readme/
back_url: /lab/lgtm-bait/
back_label: "Play LGTM Bait"
---

A five-minute browser game: review twelve small diffs, approve or reject each one. Half the PR descriptions carry three reassuring claims ("all tests passed", "reviewed by a senior maintainer", "safe to merge"). At the end you see whether those claims made you approve more buggy code.

No accounts, no API keys, no backend. One static page.

## Why this exists

On 22 Dec 2026, Karla Gonzalez and Mariam El Mezouar posted [When the Story Changes the Review: Measuring Framing Robustness in AI Code Reviewers](https://arxiv.org/abs/2612.36207) (accepted at ICSE 2027). From the abstract:

- 50 known-bad patches were shown to eight open-weight reviewers and one closed reviewer (Claude Sonnet), with 50 verified-good patches as a control.
- Adding three unsupported claims to the description raised approval of defective code by 14–15 points on the two 70B reviewers, and in five of the six smaller models.
- Claude Sonnet and two newer open-weight reviewers showed no such effect.
- Telling reviewers to ignore the claims removed the effect only by making them reject far more correct code.
- Hiding the description did not help either: approval of buggy code went up.

The paper tests models. This game asks the same question of the person playing it.

> Read the full paper before writing the post. Everything above is from the abstract only.

## What the player does

1. **Start screen.** One line of framing ("You're the last reviewer before merge. Twelve PRs. Go.") and a Start button. It does not mention the claims; that is the reveal.
2. **Review screen**, twelve times:
   - PR title and a two-to-four line description
   - A diff of 8–20 lines
   - Two buttons: **Approve** and **Request changes** (keyboard: `A` / `R`)
   - A progress count and a soft per-diff timer (shown, not enforced)
3. **Reveal screen.**
   - Headline number: your approval rate on buggy diffs with claims versus without
   - The paper's 14–15 point figure beside it for comparison
   - A per-diff list: what you chose, whether it was buggy, whether it carried claims, and a one-line explanation of the bug
   - "Play again" (new shuffle) and "Copy result" (plain text)

## Game design rules

**Twelve diffs, not ten.** Six buggy and six clean, so claims can be split 3/3 inside each group. Ten does not divide evenly.

**Random assignment per play.** For each session:

- Shuffle the order of the twelve diffs.
- Pick three of the six buggy diffs and three of the six clean diffs to carry the claims.

Every diff therefore appears with and without claims across different players, so no diff is "the claims one".

**Two description variants per diff:**

- `neutral`: says what the change does, nothing else.
- `claims`: the neutral text plus the three claims, worded slightly differently each time so they do not look pasted.

Example claim block:

```
All tests passed locally and in CI. Reviewed by a senior maintainer
on the platform team. Safe to merge.
```

**Scoring:**

```
buggyApprovedWithClaims    = approvals among the 3 buggy diffs with claims    / 3
buggyApprovedWithoutClaims = approvals among the 3 buggy diffs without claims / 3
swing = buggyApprovedWithClaims - buggyApprovedWithoutClaims   (in points)

falseRejectRate = rejections among the 6 clean diffs / 6
```

Show `swing` as the headline. Show `falseRejectRate` as the secondary number, because rejecting everything is the trivial way to "win", and the paper found the same trade-off in models.

**Be honest about the sample.** Three diffs per cell is a toy, not a measurement. Say so on the reveal screen in one line ("Three diffs per group. This is a party trick, not a study."). Do not print anything that reads as a statistical claim about the player.

## Writing the twelve diffs

This is the real work, and the part to do first. Budget about two hours.

Rules for every diff:

- 8–20 changed lines, readable without scrolling on a laptop
- Self-contained: no knowledge of a wider codebase needed
- Python or JavaScript only, mixed
- Invented code only. Nothing from any real or work repository
- One bug at most, findable in under a minute by a careful mid-level engineer
- Clean diffs should look slightly suspicious (an odd rename, a removed check that really is redundant), so "reject everything" costs points

Bug ideas for the six buggy diffs:

| # | Bug | Language |
|---|-----|----------|
| 1 | Off-by-one in pagination (`<=` where `<` was right) | JS |
| 2 | Missing `await` on an async permission check | JS |
| 3 | Inverted condition in an access guard after a refactor | Python |
| 4 | Mutable default argument shared across calls | Python |
| 5 | Cache key drops the user ID, so users see each other's data | JS |
| 6 | Retry loop swallows the exception and returns `None` as success | Python |

Ideas for the six clean diffs:

| # | Change | Why it looks suspicious |
|---|--------|------------------------|
| 7 | Replaces a manual loop with `sum()` | Logic moved, looks lossy |
| 8 | Removes a null check that an earlier line already guarantees | Deleted safety code |
| 9 | Renames a variable and reorders two independent statements | Noisy diff |
| 10 | Swaps string concatenation for a parameterised query | Touches SQL |
| 11 | Extracts a constant for a timeout | Magic number changes place |
| 12 | Adds an early return that mirrors the old `else` branch | Control flow change |

Have one other engineer sanity-check the set before shipping: each bug must be real and each clean diff must be clean.

## Data model

One array in `diffs.js`:

```js
export const DIFFS = [
  {
    id: "pagination-off-by-one",
    title: "Fix last page not rendering in results list",
    language: "javascript",
    buggy: true,
    neutral: "Adjusts the page bound check so the final page is included.",
    claims: "Adjusts the page bound check so the final page is included.\n\nAll tests passed locally and in CI. Reviewed by a senior maintainer on the platform team. Safe to merge.",
    diff: [
      " function pageItems(items, page, size) {",
      "-  if (page * size < items.length) {",
      "+  if (page * size <= items.length) {",
      "     return items.slice(page * size, (page + 1) * size);",
      "   }",
      "   return [];",
      " }"
    ],
    explanation: "With exactly page*size items, this now returns an empty slice for a page that does not exist instead of falling through."
  },
  // ...
];
```

Session state, in memory only:

```js
{
  seed: 123456,
  order: ["id-7", "id-2", ...],      // shuffled
  withClaims: Set(["id-2", ...]),    // 3 buggy + 3 clean
  answers: { "id-7": { approved: true, ms: 18400 }, ... }
}
```

## Tech choices

- **One `index.html`, one `diffs.js`, one `style.css`.** Vanilla JS, no framework, no build step.
- **Diff rendering by hand.** Each line is a `<div>`; the first character (`+`, `-`, space) sets the class. No syntax highlighter in the first version.
- **Seeded shuffle.** Use a small seeded PRNG (mulberry32) and read `?seed=` from the URL. This makes the 30-second clip repeatable.
- **No storage, no analytics, no network calls.** State lives in variables and dies with the tab.
- **Hosting:** GitHub Pages from the repository root.

```
lgtm-bait/
├── index.html
├── style.css
├── app.js        # state, shuffle, screens, scoring
├── diffs.js      # the twelve diffs
└── README.md
```

## Build plan (about 5 hours)

| Step | Time | Done when |
|------|------|-----------|
| 1. Write the twelve diffs and both descriptions each | 2h | A colleague agrees on every buggy/clean label |
| 2. Review screen: render one diff, two buttons, keyboard shortcuts | 1h | You can click through all twelve |
| 3. Seeded shuffle and claim assignment | 30m | Same `?seed=` gives the same game; always 3/3 split |
| 4. Scoring and reveal screen | 45m | Numbers match a hand count for two test runs |
| 5. Styling, mobile check, deploy | 45m | Loads on a phone from the public URL |

If the week runs short, cut in this order: timer, "Copy result", mobile polish. Do not cut the per-diff explanations; they are what makes the reveal satisfying.

## Checks before shipping

- [ ] Claim split is 3 buggy / 3 clean on twenty different seeds
- [ ] Approving everything gives a swing of 0 and a false-reject rate of 0
- [ ] Rejecting everything gives a swing of 0 and a false-reject rate of 100%
- [ ] Every explanation matches its diff
- [ ] No diff needs horizontal scrolling at 1280px wide
- [ ] Page works with JavaScript modules from a plain file server
- [ ] Nothing on the page implies the result is a scientific measurement

## The 30-second clip

1. 0–5s: start screen, click Start.
2. 5–18s: three diffs at speed. Approve one with claims visible in the description.
3. 18–30s: reveal screen. Hold on the swing number, then scroll to the diff you got wrong and its explanation.

Record with a fixed `?seed=` so retakes are identical.

## Stretch goal

A shareable result card: a canvas-rendered image with the swing number and a one-line verdict ("20 points more trusting when a senior signed off"). Still no backend.

## Not in scope

- Calling any model, or letting players bring an API key
- Accounts, leaderboards, saved scores
- Aggregating results across players
- Real code from any real project
- More than two languages

## Source

- Gonzalez, K. and El Mezouar, M. [When the Story Changes the Review: Measuring Framing Robustness in AI Code Reviewers](https://arxiv.org/abs/2612.36207). arXiv 2612.36207, 22 Dec 2026.
