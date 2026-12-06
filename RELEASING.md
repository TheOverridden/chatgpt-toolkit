# Release guide

Intended repository: TheOverridden/chatgpt-toolkit. It has not been created by this package. Review the proposed MIT license and source before publishing.

## Initial setup (Windows PowerShell)
Install Git and [GitHub CLI](https://cli.github.com/). Extract this ZIP into its own directory, open a terminal there, and run:

```powershell
gh auth login
git init -b main
git add .
git commit -m "Prepare ChatGPT Toolkit v1.1.0"
gh repo create TheOverridden/chatgpt-toolkit --private --source=. --remote=origin --push
```

Use the TheOverridden account. If Git requests author identity, configure your chosen name and GitHub-provided noreply email. If a repo already exists, stop and inspect it rather than overwriting. Enable Actions and allow workflow pushes in CLI authorization. Do not include private chats, exported backups, account details, or credentials.

After reviewing the code and license and testing the local script in Firefox, run:

```powershell
git tag v1.1.0
git push origin v1.1.0
```

The tag workflow tests the code, builds release assets and creates a **draft**, never publishes automatically. Review the draft under Releases. When ready to distribute, make the repository public in Settings and publish the draft as the latest stable release. Private assets are not a reliable unauthenticated update feed; if staying private, continue installing local ZIPs.

## Auto-update installation
After the stable release is public, open https://github.com/TheOverridden/chatgpt-toolkit/releases/latest/download/chatgpt-toolkit.user.js in Firefox and confirm installation/update in Violentmonkey. Keep the existing name and namespace; preferences remain local. Ensure automatic updates are enabled and run a manual update check. The `.meta.js` file provides version metadata and `.user.js` provides executable code. No custom updater runs in ChatGPT.

## Future releases
Update script version and visible labels, changelog and test status. Test offline and in Firefox, commit, push and create a matching vX.Y.Z tag. Review the draft and publish as latest stable. Never reuse published tags. Keep update URLs and namespace unchanged. Protect the maintainer account with two-factor authentication: a compromised update can execute code in ChatGPT. For rollback disable automatic updates and reinstall a known-good ZIP. GitHub Actions and remote updates have not been verified live.
