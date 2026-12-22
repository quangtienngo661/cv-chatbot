# How AI was used

## Tools

- **Claude Code** (Anthropic's Claude models) for the design discussion, the implementation plan, the code, the tests and
  the documents in this repository.
- **A separate Claude session or agent** as an independent reviewer of the design, the plan and the finished work.

## Who did what

| Part | AI | Owner |
|---|---|---|
| Design | Proposed options with trade-offs and wrote the spec | Chose every option; see the [decision record](docs/superpowers/decisions/2026-12-21-cv-feedback-chatbot-decisions.md) |
| UI | Built the mockup, then the components from it | Approved the mockup |
| Plan | Wrote the task list | Approved it |
| Code and tests | Wrote them task by task, test first, and merged pull requests once CI passed | Allowed that, and checks the work at the planned stops |
| Accounts, keys, deployment | Prepared the files and checklists | Creates the accounts and enters the keys |

## One AI output that was rejected or fixed

> **TODO (owner):** describe one real example in your own words: what the AI produced, why it was wrong, and what you
> did about it.
