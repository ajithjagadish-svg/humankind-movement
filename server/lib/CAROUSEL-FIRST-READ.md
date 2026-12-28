# Carousel first-read standard (from 2026-11-14)

Why: Ajith's feedback on 2026-11-14: our carousels were hard to follow on the first read and only made sense (and were appreciated) on the second read; slides also had too much blank space.

Causes found:
1. The cover held back the answer (an older rule said "hold back the answer"). A stranger cannot tell what the carousel is for.
2. Headlines were fragments that needed the slide before them ("And strength counts as well.", "So who is this for?").
3. A claim and its caveat sat on different slides (suggestions on slide 3, catches on slide 4), so the reader had to hold one in memory and map it across.
4. Abstract slides: no example, so nothing to picture; terms like "very low certainty" were not defined.
5. Short text on a big canvas left half the slide blank.

The standard (the checker in carouselStandards.js flags most of these; the rest is the cold-read test):
- Answer first. The cover states the main point in the line under the headline. A question alone is fine only if the line under it gives the answer.
- Every headline is a full sentence that makes sense if the slide is screenshotted alone. Put the But/And/So at the start of the sentence under it.
- Put a claim and its caveat on the SAME slide (use the rows layout: suggestion | catch).
- Most slides carry one concrete picture: a number, a list, or an example (the `example` field, label "For example", "Our view" or "A rule of thumb").
- Define a term the first time it appears (for example "very low certainty" means the real effect could differ a lot from what studies found).
- End with "In one line": the whole carousel in one sentence (the `takeaway` field on the last slide).
- Fill the slide: bigger type for short text (movement and corporate text layouts scale it), the example/takeaway box sits above the footer. No slide should be more than about a third blank.
- Name the source of a guideline or study on the cover or slide 2, not only in the small print.
- Honesty rules stay: published research is not our study, our view is labelled, limits are stated, no medical advice.

The cold-read test (required before showing Ajith, same default as the Grok/ChatGPT/Gemini round):
1. Send ONLY the slide text, one slide per line, to ChatGPT (the cold reader), Gemini and Grok. No images, no names.
2. Ask: main point in one sentence; which slide needed a reread and why; anything unclear or unsupported; best fix.
3. Pass = their one-sentence summary matches ours and nobody needs a reread. Fix and repeat until it passes.
4. Verify any number they dispute against the primary source before changing it (reviewers are leads, not evidence).

Code: base.js calloutHtml, index.js (example/takeaway boxes on every layout), movement.js and corporate.js text layouts (type scales by length), carouselStandards.js (fragment headline, blank slide, cover, recap, concreteness checks; MAX_SLIDE_WORDS now 48).

## Numbers and labels gate (added 2026-11-18)

Why: Ajith had to come back and refine carousels after they were built. The Sandwich Generation slide 3 showed "about $1,000 a month" next to "higher-risk caregivers" and nobody could tell what the money was for, whom it was for, or what "higher risk" meant. The rule "define a term the first time it appears" already existed, but nothing enforced it and no cold read was run.

Every build must pass this before it is shown to Ajith:
- Every number says what it measures, for whom, and over what period ("medical spend, per person, per month"). A bare "$1,000" or "1.7 times" is not allowed.
- A ratio always names what it is compared with ("1.7 times the medical spend of people at lower risk").
- Every category label (higher risk, lower risk, at risk, breaking point) is defined on the same slide or an earlier one, in the source's own words (for example "flagged by the report's own burnout risk assessment"). Define it positively. Never put "the source does not say how" on a slide; keep limits like that in the last slide's small print.
- Money from another country: the ratio is usually clearer than the currency. Prefer "about 1.7 times" to dollars for a non-US audience.
- The cold-read prompt (ChatGPT, Gemini, Grok) must include: "For every number, say what it measures and for whom. For every label, say what it means. Where you cannot tell, say so." Pass = all of them can answer from the slide alone.
- Code: carouselStandards.js now errors on a money figure with no purpose word, a comparative ratio with nothing to compare, and a risk or breaking-point label with no definition. These show as errors in the editor, the list and check-carousels.js.

## Spoken-English test (added 2026-11-18, applies to EVERYTHING)

Every line Ajith could see, in any carousel slide, teaser, caption, Story card, Reel script, Substack or blog intro, must be something a person would say out loud in a conversation. "Caregivers at higher risk of burnout had about 1.7 times the medical spend" fails: nobody talks like that. Say "Caregivers close to burnout spent more on healthcare. About 1.7 times as much as people at lower risk."
- Code: `spokenCheck(text)` and `STIFF_PHRASES` in server/lib/carouselStandards.js. Known written-English habits (approximately, individuals, utilise, in order to, furthermore, prior to, "had about N", were found to, associated with, incurred, PMPM...) are ERRORS on slides; semicolons, passive voice and long brackets are warnings. Call `spokenCheck` on captions and scripts too.
- The code only catches known habits. The real test is the read-aloud step: before showing Ajith anything, read every line as if saying it to a friend, and have ChatGPT, Gemini and Grok do the same: "Flag any line nobody would say out loud, and give the way you would say it."
- Rewrite pattern: use a plain verb (spent, went up, found), a short sentence, the comparison in the same breath, no noun stacks ("medical spend per person per month").
