# Store skills

`skills-store/pi-preset/git-conventions` is local policy. Review changes against the index protection and draft-only scenarios, not another repository's commit history.

`skills-store/mattpocock` tracks [mattpocock/skills](https://github.com/mattpocock/skills) at `558baad362af1352fb24c7998d758ba15ed8d581` (MIT). Only `skills/engineering`, `skills/productivity` and LICENSE are included. Remove the category prefix, rename engineering/README.md to ENGINEERING.md to avoid a collision, and retain every skill directory including companion files.

1. In a separate upstream checkout compare the recorded revision to the proposed revision with `git diff <old> <new> -- LICENSE skills/engineering skills/productivity`. Review new commands, external writes, implicit invocation and changed dependencies. Flag name collisions before importing.
2. Report the proposed revision and behavioral changes. Wait for authorization. Do not mix local adaptations into upstream text: use the Pi loader.
3. After importing, compare all blobs against `git ls-tree -r <new> LICENSE skills/engineering skills/productivity` with `git hash-object`. Update this revision, the guide and the tests. Verify both interview commands in Pi, including numbered recommendations and glossary loading.
