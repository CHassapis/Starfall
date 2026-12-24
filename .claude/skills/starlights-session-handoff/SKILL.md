---
name: starlights-session-handoff
description: Load before ending a Starfall session, before context is compacted, or after finishing a milestone — how to record progress in docs/ai/CLAUDE_HANDOFF.md so the next session resumes without rereading the code or conversation.
---

# Recording progress

Update `docs/ai/CLAUDE_HANDOFF.md` (keep it under ~80 lines; replace stale lines, don't append a diary):
- **Task** and **branch/worktree**; **status** split into done (committed + tested), done but untested,
  in progress (uncommitted files listed), not started.
- **Last milestone** with commit hashes; **next concrete step** (file and symbol to open first).
- **Tests run** with results and what they didn't cover; **blockers**; **coordination** notes for other agents.
- Relevant files as `path:Symbol`, not code.

Then commit the handoff with the work (WIP commits on your own branch are fine; squash before publishing).
Durable facts that outlive the task (where things live, decisions) go into the matching skill or
`docs/ai/DECISIONS.md` once, not into the handoff. Never put secrets, tokens or player data in it.

# Ending a mission (the owner's directive, section 9)
Report, then stop and wait for approval before merging, pushing or deploying:
branch and starting commit · changes completed · reused code and attribution · tests run and results · known
limitations · database and compatibility risks · integration dependencies · review instructions.
