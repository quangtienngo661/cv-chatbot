# Keep AI_USAGE.md up to date

When a large piece of work is finished, update `AI_USAGE.md` in the same pull request, without being asked.

**Large** means a feature, a milestone, a round of review fixes, a test against real AI services, or a deployment. Small
fixes and wording changes don't count.

What to update:

1. Add one row to "Work log": date, what was done, what AI did, what the owner decided, how it was checked.
2. If AI got something wrong and it mattered, add a row to "Mistakes found along the way".
3. Correct any other line that is no longer true.

Rules:

- Write only what the commits, the pull request, the decision record or the conversation show. Never invent an example.
- Name who really found a problem: the owner, an AI reviewer, or a test. Never credit the owner with a finding they did not make.
- Don't rewrite "One AI output that was rejected" unless the owner asks: it is the owner's own example.
- Say what has not been checked. English, short, no private data.
- Tell the owner in the final report what was changed in this file.
