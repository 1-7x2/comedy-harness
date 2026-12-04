---
name: deep-research
description: Research a question across several independent web sources - split it into sub-questions, run targeted web_search and web_fetch calls, cross-check conflicting claims, separate verified facts from gaps, and write a short report with citations.
autoinvoke: true
---

# Deep research

Answer with evidence, not memory. Every important claim in the report links to a page you actually opened.

## 1. Plan

1. Restate the question in one line, with what a good answer looks like (a recommendation, a comparison, a
   number, a timeline).
2. Split it into 3-6 **sub-questions** that can each be searched on their own. Example for "Should we move
   from Jest to Vitest?": speed difference; API compatibility; ESM/TypeScript support; migration effort;
   maintenance and adoption.
3. Note what "current" means: check today's date and prefer sources from the last 12-24 months for anything
   that changes (prices, versions, APIs, laws, rankings).
4. Put the sub-questions in `todo_write`. If `delegate_task` is available and the sub-questions are independent,
   hand each one to a helper and ask for findings with URLs.

## 2. Search well

- One `web_search` per sub-question, with specific words: product names, version numbers, error text, the
  year. Rephrase rather than repeat a search that returned junk.
- Prefer **primary sources**: official docs, changelogs, release notes, standards, the original paper or dataset,
  the company's own announcement, source code. Then reputable independent ones (well-known publications,
  maintainers' blogs, benchmark write-ups with their method shown).
- Be wary of: SEO listicles, pages with no date or author, AI-generated summaries, vendor comparisons of their
  own product, forum answers older than the current version.

## 3. Read, do not skim the snippet

`web_fetch` the promising results and read the relevant part. For each source note: URL, date, who wrote it, and
the exact claim (a short quote for numbers or strong statements). A search snippet alone is never a citation.

## 4. Cross-check

- Each key claim needs **two independent sources**, or one primary source. Two pages copying the same press
  release count as one.
- When sources disagree, find out why: different dates, versions, definitions, or test setups. Prefer the newer
  primary source, and say there is disagreement.
- Numbers: check units, dates and what was measured. Do not combine figures from different methods as if they
  were comparable.

## 5. Know when to stop

Stop when each sub-question is answered or you have tried two or three good searches without finding more.
Record it as a **gap** instead of filling it with a guess.

## 6. Report

```markdown
## Answer
<2-4 sentences answering the question directly, with your confidence.>

## Findings
- <Claim.> [1][3]
- <Claim with a number: "cold start 1.8s vs 4.2s on their benchmark".> [2]

## Disagreements and uncertainty
- <Source A says X, source B says Y; likely because ...>

## Gaps
- <What could not be verified and how one could check.>

## Sources
1. <Title> — <site>, <date>. <URL>
```

Keep it concise: findings over narrative. Mark your own inferences as such ("likely", "my reading"). Never
invent a source, a quote, a number or a URL. If the web tools are off, say so instead of answering from memory.
