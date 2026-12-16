# Portfolio site

## Start

- Confirm the repository root, remote, branch, upstream and working tree. Fetch before editing when a remote is available. Preserve existing work and confirm the target branch before applying changes.
- Read the relevant issue or PR and acceptance criteria. Keep implementation notes in the repository. The site must work from this checkout alone, without sibling preview folders or local source paths.

## Verify

- For script changes run `node --check portfolio.js` and `node --check orbit.js` from the repository root.
- Preview locally with `python -m http.server 8000 --bind 127.0.0.1`. Check the affected routes and assets in a browser. Check links, fallback images, and desktop and mobile layouts.
- For viewer changes, check all four models, touch and mouse guidance, explode and assemble, label clearance, reset and transparency where supported. Check portrait and landscape. Report which checks used emulation and which ran on physical devices.

## Finish

- Stage explicit site files only. Keep original CAD, private paths, credentials, source documents, comparison pages and temporary renders outside the public repository.
- Treat changes to the publishing branch as a release. Wait for explicit approval before publishing. After an approved push, verify the remote commit and the live site separately.
- Report changed files, decisions, local checks, live checks and outstanding work. Keep private handoff details out of public files and commit messages.
