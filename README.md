# ChatGPT Toolkit 1.2.2

A self-contained Violentmonkey userscript for ChatGPT, with local conversation navigation, exports and productivity tools. No API keys, remote scripts, telemetry, or server-side transcript access.

## Install / upgrade

Install from the [latest stable release](https://github.com/TheOverridden/chatgpt-toolkit/releases/latest/download/chatgpt-toolkit.user.js). Violentmonkey checks the metadata asset for updates. Enable automatic updates in Violentmonkey and use its update check to test the installation. A local ZIP remains available for manual recovery.

1. Extract the release ZIP. Keep your previous working release as a backup.
2. Open the existing ChatGPT Toolkit script in Violentmonkey.
3. Replace its entire contents with `chatgpt-toolkit.user.js`, then save (Ctrl+S).
4. Refresh ChatGPT once. Existing preferences and bookmark IDs are retained.

The panel docks in the right gutter, becomes narrower when necessary, and disappears on empty chats. On extremely narrow screens, use the toggle shortcut to open a temporary overlay.

## Screenshots

Offline Chromium screenshots of synthetic chat content (not live ChatGPT):

![Toolkit panel](docs/toolkit-panel.png)

![Toolkit settings](docs/toolkit-settings.png)

## Features

- **Export chat:** scan the active rendered branch and export Markdown, JSON, plain text, Markdown + images ZIP, or code ZIP. The exporter scrolls through the chat and restores your original scroll position on completion.
- **Preview / select:** performs a full scan, displays verification warnings and a Markdown preview, and lets you export all messages, an inclusive one-based message range, or bookmarks. Preview text is capped at 250,000 characters; the download is not subject to that preview cap. Select an export format before saving.
- **Verification:** checks for overlapping samples, duplicate IDs, missing IDs, gaps in numbered turns, stalled scrolling, and whether both ends were reached. It cannot certify server-side completeness. Direct exports ask for confirmation on warnings.
- **Navigator:** search text, view an outline, bookmark messages, name bookmarks, copy Markdown, and jump to loaded or unloaded messages. Scan to populate the entire index. The index is in memory only. Rescan after new messages or changing a branch.
- **Copy MD:** copy any visible message; Navigator also offers MD buttons for indexed messages. Browser clipboard access may be restricted.
- **Code ZIP:** includes fenced code blocks with language-derived extensions, a manifest and the transcript. Inline code is not extracted. Filenames are generated, not inferred from project paths.
- **Scroll memory:** saves a message anchor and scroll offset for up to 200 conversation routes. Restoration is best effort if the anchor is not loaded; approximate pixel position is the fallback. Toggle it or clear its history in Settings.
- **Settings:** change shortcuts, toggle scroll memory or preview-before-export, choose token counting method, back up/import preferences, bookmark IDs/names and scroll positions, or inspect layout diagnostics. Backup files contain conversation route identifiers and bookmark names; keep them private. Import replaces existing preferences and metadata after confirmation.
- **Existing features:** per-message and per-role token counts, live draft estimate, collapsible replies, smooth scrolling, top/bottom navigation, adaptive panel and empty-chat visibility.

## Default keyboard shortcuts

| Shortcut | Action |
|---|---|
| Alt+Shift+K | Toggle panel |
| Alt+Shift+N | Open Navigator |
| Alt+Shift+E | Export chat |
| Alt+Shift+C | Collapse / expand replies |
| Esc | Close dialogs / overlay |

Change the four letter shortcuts in Settings. Browser/OS shortcuts can take precedence.

## Token counts

Default counts are an improved heuristic based on letter sequences, numbers, punctuation and UTF-8 bytes. Optional local byte-pair encoding (BPE) accepts an `o200k_base.tiktoken` rank file using Settings → Import vocabulary. The vocabulary is not bundled; download it separately from the official OpenAI public encoding endpoint if desired: https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken . The imported vocabulary is saved in IndexedDB on the current site origin and loaded automatically after refresh. If storage is unavailable, the toolkit reports session-only operation. Remove it in Settings → Remove saved vocabulary. JavaScript Unicode pre-tokenization and long-piece fallback can differ from the reference tokenizer, so all results remain approximations. No claims about actual GPT model context, hidden instructions, billing, image tokens or cached tokens.

## Image archives and privacy

Image ZIPs contain `conversation.md`, `images.json` and accessible raster images. Extract the archive before viewing. Image requests are made only for explicit image exports, using displayed image URLs, without cross-origin credentials. Existing same-origin credentials can be used for same-origin image retrieval. Limits: 20 MiB/image, 100 MiB total, 500 attempts. Unsupported, expired, blocked or oversized images are recorded in the manifest. Original attachments, hidden context and interactive widgets are not exported. The scan does not use private APIs. The script stores local preferences and bookmark/scroll metadata but not persistent transcripts. Exported files can contain private conversation content; share carefully.

## Development / validation

See [RELEASING.md](RELEASING.md) for setup and publication. No external JS dependencies. Node syntax check: `node --check chatgpt-toolkit.user.js`. Browser regression fixtures: `python -m pip install playwright`, `python -m playwright install chromium`, then `python tests/test_browser.py`, `python tests/test_virtualized.py`, and `python tests/test_interaction.py`. The test uses Chromium and simulated message markup, route changes and storage; it does not connect to ChatGPT. Set `CHROMIUM_PATH` to a local executable if needed. Also run `python tests/test_layout.py` and `python tests/test_persistence.py`. The latter simulates storage across new documents. See `CHANGELOG.md` and `TESTING.md` for verification scope and limitations.

This is an unofficial project, not affiliated with OpenAI. ChatGPT interface changes may break detection; the script never attempts to bypass access controls. Distributed under the MIT license; see LICENSE.

## 1.0.2 customization and recovery

- Select Dark (default), Light or System theme.
- Hide optional dock controls in Settings; Settings and Export chat remain available.
- Drag a dialog header to move it, or its bottom-right handle to resize (arrow keys also resize when the handle is focused). Layouts are saved per dialog and clamped to the current viewport. Reset dialog layouts restores defaults.
- Automatic local recovery snapshots keep up to three recent metadata states on this browser origin, subject to storage quotas. Download the latest snapshot or use the normal manual backup. Import replaces current metadata after confirmation and saves a pre-import recovery snapshot. Clearing recovery backups removes the stored snapshots; a later settings change can create another if automatic backups are enabled. These are not cloud backups or transcript archives.
- Built-in help reflects your chosen shortcuts. Vocabulary storage, theme and snapshot count are included in diagnostics.
- Expensive dock measurement is deferred during smooth-wheel animation; message controls refresh after scrolling or within a bounded delay. Native rendering stutters may still occur.

Optional tokenizer comparison: install `tiktoken`, download the official vocabulary, set `O200K_VOCAB` to its path and run `python tests/test_tokenizer_reference.py`. The reference comparison has not been executed in the development environment (dependency and vocabulary unavailable). The JavaScript tokenizer is still an approximation; the probe reports differences rather than hiding them.

## 1.2.0 advanced navigation

- Navigator → Minimap: click a token-scaled message marker to jump. Blue markers are prompts, gray markers are replies; outlined markers intersect the viewport, stars mark bookmarks, N marks notes. Scan entire chat for unloaded messages; a partial index is labeled, not treated as complete. The map is a message-level overview, not a pixel-accurate scrollbar.
- ↑/↓ Prompt in the dock: move to the previous or next indexed user message relative to the viewport center. Scan when an unloaded prompt is not indexed. The advanced control row can be hidden in Settings.
- Commands button, or Ctrl+Alt+P outside editable fields: search actions, choose with arrows and Enter, Escape closes the dialog.
- Note next to a message or in Navigator: edit up to 2,000 characters of private text. Search includes notes; the Notes tab filters indexed messages with notes. Notes are stored locally by conversation route and message ID, and can be deleted individually or cleared in Settings. Notes are separate from exports, settings backups and recovery snapshots; clearing site storage deletes them. Fallback message IDs may change. Site-local storage is not encrypted or a secure vault.

## 1.2.1 navigation reliability

- Prompt buttons search in the requested direction and load nearby virtualized turns without requiring a full scan. Searches are bounded and cancellable by clicking, scrolling or navigation keys.
- Indexed message jumps search toward the target instead of restarting at the top. Align the chat scroller directly, with bounded layout-settling retries; failed searches report uncertainty rather than jumping indefinitely.
- The minimap includes readable message excerpts and small token-size indicators. The Commands button remains available if Ctrl+Alt+P conflicts with local shortcuts.
- Dock sizing measures rich content and growing composer containers, and constrains the panel to the available gutter unless explicitly opened as an overlay.

## 1.2.2 prompt and command reliability

- Track the most recently selected prompt identity across repeated navigation, including clamped scroll boundaries. Search only newly loaded turns in the requested direction; no full scan is required for nearby prompts. Long virtualized searches remain bounded and best effort.
- Command palette: search, click a result, use arrow keys/Enter, or click Run selected command. Palette navigation keys are handled before page-level keyboard shortcuts when focus is inside the palette.
