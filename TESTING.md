# 1.2.2 validation

User-reported v1.2.1 acceptance: 21 passed, 4 failed, 1 untested (version label). Failures: previous prompt, repeated steps, no-scan navigation, palette search/execution. Changes are candidates pending CI and Firefox acceptance; exact live palette failure was not specified.

# 1.2.1 validation

User reported that v1.2.0 forward prompts, minimap jumps, Firefox shortcut and rich-content/composer dock sizing had issues; notes and exporter worked in live use. The fixes are candidates pending CI and manual Firefox testing.

# 1.2.0 validation

- Added offline Chromium fixture for minimap, prompt stepping, command palette, private notes, route isolation and export privacy. Existing suites remain required. GitHub Actions results and live Firefox acceptance are pending.

# 1.1.1 validation

- Runtime code differs from 1.1.0 only in its three version labels. Release checks now verify LF source, visible version labels and inclusion of `.gitattributes`.
- GitHub Actions regression and draft release checks are required before publication; actual Violentmonkey upgrade, Firefox behavior and reference tokenizer parity still require verification.

# 1.1.0 validation

- Node syntax, offline release asset/checksum/tag/repository validation, and core browser fixture: PASS.
- Compared runtime source to 1.0.2: identical after normalizing version labels. Prior 1.0.2 results are below; not all suites were rerun for this metadata-only release.
- Two screenshots captured from a synthetic offline Chromium fixture.
- Hosted GitHub Actions: both workflows passed, including draft release creation. Actual remote auto-updates, live Firefox, and reference tokenizer parity: unverified.

# 1.0.2 validation

- Node syntax: PASS.
- `test_browser.py`: PASS core controls, navigator, synthetic BPE, preview, selection, code/image ZIP, Markdown export, scroll restoration, backup import and visibility.
- `test_virtualized.py`: PASS 20/20 message scan, unloaded-message jump, adaptive widths, duplicate-ID warnings.
- `test_interaction.py`: PASS clipboard stub, wheel easing/direction reversal and shortcuts.
- `test_layout.py`: PASS six simulated viewport sizes (1440×900 to 300×500).
- `test_persistence.py`: PASS simulated IndexedDB/localStorage reload and removal, theme and control visibility, actual pointer drag/resize, geometry restoration/reset and recovery download. The real-origin fixture was blocked by browser navigation policy, so persistence uses storage stubs carried across fresh browser documents, not actual disk-backed Firefox storage.
- `test_tokenizer_reference.py`: NOT RUN; reference dependency and official vocabulary unavailable in this environment.
- No live ChatGPT or Firefox testing, no measured performance benchmark. GitHub not published.

# Validation — 1.0.1

Performed in an offline Chromium environment using Playwright; navigation and persistent storage were simulated. A live, authenticated Firefox/Violentmonkey session was not available. Test fixtures do not access real ChatGPT accounts or conversations.

| Check | Result |
|---|---|
| Node.js syntax validation | Passed |
| Existing controls: token estimates, role totals, collapse/expand, top/bottom | Passed |
| Named bookmarks, navigator search and outline, settings and backup | Passed |
| Synthetic BPE vocabulary import and known byte merge | Passed |
| Export preview, inclusive message range, bookmark selection | Passed |
| Code ZIP CRC integrity and code whitespace | Passed |
| Image ZIP CRC integrity and PNG bytes | Passed |
| Full Markdown download | Passed |
| Scroll restoration, backup import, empty chat transitions, three supported message layouts | Passed |
| Virtualized export: 20 of 20 sequential numbered messages | Passed |
| Jump to unloaded message | Passed |
| Normal and slim panel widths | Passed |
| Duplicate message ID warning | Passed |
| Copy Markdown action with clipboard stub, smooth wheel direction reversal, default navigator shortcut and Escape | Passed |

The interaction test initially exposed a shortcut that was suppressed while a checkbox held focus; the event filter was corrected and the interaction test passed on the final script. The other suites passed immediately before that isolated shortcut correction. No live Firefox performance measurements were made. Actual clipboard permissions, image cross-origin behavior, exact reference tokenizer parity, very long live chats, and real SPA route behavior still need manual validation. Verification is best effort rather than proof of export completeness. The official vocabulary could not be retrieved for inclusion; optional BPE import was validated with a small synthetic vocabulary only.

Manual acceptance: upgrade the installed script; open an empty chat and then an existing long chat; verify docking and navigation; test direct export and preview/range/bookmark downloads; check code and image archives; confirm settings, clipboard and scroll memory; test shortcuts with your browser/OS. Keep the prior release ZIP until satisfied.

## v1.0.1 layout patch
All three existing offline Chromium fixtures and JavaScript syntax check passed. New `tests/test_layout.py` checked aligned checkboxes and shortcut inputs, paired actions where applicable, and dialog bounds/horizontal overflow at 1440×900, 1024×768, 768×600, 480×640, 360×640 and 300×500. All passed. Live Firefox/ChatGPT visual verification remains pending.
