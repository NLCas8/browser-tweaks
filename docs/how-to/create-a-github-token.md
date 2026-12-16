# Create a GitHub token

"What's new", "Status instead of reason", "Author column", "Mark
Dependabot pull requests as done", "Show review comments in the rich
diff", "Line count in pull request lists" and "Team first in the assignee
picker" read from GitHub's API. They need a token that can only read.

1. Open [new fine-grained token](https://github.com/settings/personal-access-tokens/new)
   on GitHub.
2. Give it a name, such as "Browser Tweaks", and pick an expiration.
3. Under **Resource owner**, pick yourself, or the organization whose
   private repositories you want covered. An organization may need to
   approve the token.
4. Under **Repository access**, pick the repositories (or all).
5. Under **Repository permissions**, set **Issues** and **Pull requests**
   to "Read-only". Leave everything else at "No access".
   For "Team first in the assignee picker", also set **Administration**
   (under Repository permissions) and **Members** (under Organization
   permissions, so pick the organization as resource owner) to
   "Read-only". The first lists the teams of a repository, the second who
   is in them. Without these, that tweak does nothing and the rest still
   work.
6. Click **Generate token** and copy it.
7. Click the extension's toolbar icon, paste the token under "GitHub
   token", and click **Save token**.
8. Reload [github.com/notifications](https://github.com/notifications), or
   the pull request you are looking at.

For repositories of more than one organization, the token must cover each
of them. When a token expires, create a new one and save it the same way.

What the token is used for: [privacy and the GitHub token](../explanation/privacy.md).
