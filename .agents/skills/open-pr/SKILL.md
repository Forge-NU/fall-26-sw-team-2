---
name: open-pr
description: Open or update a pull request for the Yuji repo - fill in the PR template within its limits, attach the saved verification report, link the issue and set the release label. Use this whenever asked to open, create, raise or draft a PR, to push work up for review, or to update or rewrite a PR description, including after new commits on a branch that already has a PR.
---

# Open a pull request

The reader is a reviewer with limited time. The description tells them what changed, the Verification section tells them how it was checked, and nothing is said twice.

## 1. Gather

```bash
git status --short
git log --oneline origin/main..HEAD
git diff --stat origin/main...HEAD
gh pr view --json number,baseRefName,body,url   # fails if there is no PR yet
```

If the branch is stacked on another one (the `Base:` line in `.kickoff/<branch>.md` says, if there is one), use that branch as the base in place of `origin/main` and name its PR in Review notes. If that PR has since merged, the base is `main` again: say so before retargeting. Uncommitted changes aren't part of the PR: ask whether to commit them.

## 2. Get a current verification report

Read `.verification/<branch>.md` (`/` in the branch name becomes `-`) and compare its `checked:` line with:

```bash
bash .agents/skills/verify-work/scripts/run-checks.sh fingerprint
```

- **No report**: use the `verify-work` skill to verify and write one.
- **Different fingerprint**: run `run-checks.sh since <old fingerprint>`, look again at any screen the changes affect, and update the report (see "After more changes" in `docs/process/verification.md`). Don't re-run everything.
- **Same**: use it as it is.

Never attach a report you couldn't bring up to date, and never edit one to claim a check that didn't run. If something is failing, say so and ask whether to open the PR anyway.

## 3. Write the description

Follow `.github/PULL_REQUEST_TEMPLATE.md`, using its headings and the limits in its comments.

- **What does this PR do?** Under 120 words: what changes and why, then up to five bullets on changed behavior, API or schema. Leave out the file list, the debugging story and anything already in Verification.
- **Review notes** and **Before merging**: only when there's something real to say; otherwise delete the heading.
- **Related Issue**: take the number from the branch, commits or conversation. Don't guess one.
- **Verification**: the report file's contents, between the `verification` markers.
- **Checklist**: tick only what you know is true. "I tested this myself" belongs to the person opening the PR: leave it unticked unless they said they did.

Match the title to recent ones (`gh pr list --state merged --limit 10`), for example `LOC-9: Find Google places and their posts in search`.

Pick one release label: `release:patch` for most changes, or `release:minor` / `release:major` (see `docs/release-process.md`).

## 4. Have the person approve what reviewers will read

**What does this PR do?**, **Review notes** and **Verification** go out under the author's name: they answer for them in review. Show all three drafts in your reply, in full and exactly as they would appear (write "none" if you propose no Review notes), and ask them to approve or edit. Then stop and wait. Silence, or a reply about something else, is not approval.

- Use their edits word for word. Don't polish or re-expand them. If an edit contradicts the diff or goes past the template's limits, say so once; their answer settles it.
- If they ask you to rewrite a section, show the new version and ask again.
- In Verification they can change wording, order and what gets emphasis, but it can't claim a check, case or step that didn't happen. If they say they checked something themselves, add it and mark it as checked by them.
- Save the approved Verification text back to `.verification/<branch>.md`, keeping the `checked:` line, so a later update starts from their wording.
- Approval of these sections is also the go-ahead to push and open the PR. Say that when you ask, so someone who wants to test first can say so.

Everything else follows from the branch, so handle it yourself without asking: title, base, related issue, Before merging, checklist, release label. Ask only when something can't be worked out or looks wrong: uncommitted changes, a failing check, no issue number to be found, or a change that might need `release:minor` or `release:major`.

## 5. Create or update

Write the description to a temporary file, then:

```bash
git push -u origin <branch>
gh pr create --base <base> --title "<title>" --body-file <file> --label release:patch
```

**Existing PR:** run step 4 first, starting from the text now in the PR, since the author may have edited it on GitHub. If the new commits don't change what the PR does, show only the Verification section, then push and replace just that, so the rest survives.

```bash
node .github/scripts/set-pr-section.mjs <number> verification .verification/<branch>.md
```

If the description has no `verification` markers (opened before this template), add a `## Verification` heading with the two marker comments where it belongs first. Change other sections only if asked.

## 6. After

Say what you filled in yourself (title, base, issue, label, Before merging) so it can be corrected. Images can't be uploaded from the command line. List the screenshot files and ask the person to drag them into the Verification section on GitHub; a later update replaces that section, so they'd need adding again. Report the PR's link and check `gh pr checks` once.
