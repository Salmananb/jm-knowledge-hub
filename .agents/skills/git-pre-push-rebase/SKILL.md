---
name: git-pre-push-rebase
description: Safely prepare and push Git changes. Use this skill whenever the user asks to push, commit and push, open a PR after pushing, update a branch, or says "push dulu", "push changes", "rebase dulu", "resolve conflict", "check latest commit", "sync with main", or asks whether the branch is up to date. It enforces fetching the latest remote, rebasing before push, preserving uncommitted work, resolving conflicts, rerunning checks, and verifying CI. It never force-pushes without explicit approval.
---

# Git pre-push rebase

Pushing should publish work that already sits on top of the latest remote branch. This skill exists to prevent stale branches, accidental overwrites, lost uncommitted changes, and broken deploys. Follow it every time a push is requested.

## Golden rules

1. **Do not push unless the user explicitly asked to push.** "Commit" alone is not permission to push.
2. **Never discard uncommitted work.** If the tree is dirty, either commit it on the current branch or stash it with a clear message before rebasing.
3. **Fetch before deciding anything.** A local `origin/main` ref can be stale.
4. **Rebase, do not merge, for a feature branch.** Use `git pull --rebase` or `git rebase origin/<branch>`.
5. **Never force-push** (`--force`, `--force-with-lease`) unless the user explicitly approved it after being told why it is needed.
6. **A rebase is not finished until the project checks pass again.**

## 1. Inspect the repository

Run these first and read the output:

```powershell
git status -sb
git branch --show-current
git remote -v
git log --oneline --decorate -5
```

Identify:
- the current branch
- its upstream (`origin/main`, `origin/feature`, or none)
- whether files are staged, unstaged, or untracked
- whether the branch is ahead, behind, or diverged

## 2. Preserve local work

If the working tree is dirty and the user did not ask to commit it:

```powershell
git stash push -u -m "pre-rebase backup <timestamp>"
```

If the work is ready, commit it first with a meaningful message. Do not use `git checkout --`, `git reset --hard`, or `git clean` to make a rebase easier unless the user explicitly approved discarding those files.

If the current branch has no upstream, decide the target branch with the user (usually `main`) before continuing.

## 3. Fetch the latest remote

```powershell
git fetch origin --prune
git status -sb
git log --oneline HEAD..origin/<target>
```

If `HEAD..origin/<target>` is empty, the branch already contains the latest remote commits. If not, the local branch is behind and must be rebased.

Check the latest remote commit and compare it with local:

```powershell
git log -1 --oneline origin/<target>
git log --oneline origin/<target>..HEAD
```

## 4. Rebase onto the latest target

For a feature branch:

```powershell
git rebase origin/<target>
```

For the main branch itself:

```powershell
git pull --rebase origin main
```

If the rebase reports conflicts:
1. Run `git status` to list conflicted files.
2. Open each file and resolve the actual intent, not just the markers.
3. Remove every conflict marker (`<<<<<<<`, `=======`, `>>>>>>>`).
4. Stage the resolved files: `git add <file>`.
5. Continue: `git rebase --continue`.
6. Repeat until the rebase completes.
7. If the resolution is wrong, `git rebase --abort` restores the pre-rebase state, then try again.

If a conflict is ambiguous (two incompatible product decisions), stop and ask the user instead of guessing.

## 5. Re-run checks

After a successful rebase, run the checks that apply to the repo. Examples:

```powershell
node --check path/to/file.js
python -m pytest
npm test
npm run build
```

Also inspect the final diff before pushing:

```powershell
git diff --stat origin/<target>...HEAD
git diff --check
git status -sb
```

`git diff --check` catches whitespace errors and conflict markers. Review the file list for secrets, credentials, large binaries, and generated files that should not be committed.

## 6. Push safely

Push the current branch to its upstream:

```powershell
git push origin HEAD
```

If the branch has no upstream:

```powershell
git push -u origin HEAD
```

After a rebase, a normal push should succeed if the branch is yours. If Git rejects it because the remote moved again, fetch and rebase again; do not force-push as a shortcut.

## 7. Verify the result

```powershell
git status -sb
git log -1 --oneline --decorate
```

If the repo uses GitHub Actions, check the run:

```powershell
gh run list --branch <branch> --limit 5
gh run watch <run-id>
```

Report the branch, commit SHA, push result, and CI status to the user. If CI fails, investigate before declaring the push done.

## Conflict resolution notes

- Prefer the version that preserves both intents when possible.
- For generated files, regenerate them from source instead of hand-merging.
- For lockfiles, resolve by rerunning the package manager, not by pasting both sides.
- After resolving, search for leftover markers:

```powershell
git grep -n -E "^(<<<<<<<|=======|>>>>>>>)"
```

- Do not commit `.env`, service-role keys, access tokens, or private keys. If one was staged, unstage it and rotate the secret if it was already pushed.

## Reporting format

Keep the final report short:

```text
Branch: <name>
Rebased onto: origin/<target> @ <sha>
Checks: <commands and results>
Push: <success/failure>
CI: <run status/link>
Conflicts: <none or what was resolved>
```
