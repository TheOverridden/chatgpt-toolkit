# 1.2.2 — Prompt and command reliability

- Track selected prompt identity across repeated steps; directional discovery considers new turns at the loaded frontier instead of reselecting visible prompts.
- Keep the dock available during transient empty navigation windows; reset prompt anchor on route changes and manual interaction.
- Improve command search ordering, keyboard event isolation, click execution and add Run selected command.
- Extend repeat-navigation and palette regressions; retain previously working minimap, notes, exporter and dock measurement.

# 1.2.1 — Navigation and dock reliability

- Replace top-first message jumps with bounded directional search and direct scroller alignment; cancel pending scroll restoration when navigating.
- Step between user prompts in both directions, including nearby unloaded turns.
- Add readable minimap excerpts, switch command palette shortcut to Ctrl+Alt+P, and constrain dock around rich diagrams and expanding composers.
- Keep annotation and exporter behavior unchanged. Live Firefox retesting required.

# 1.2.0 — Advanced navigation

- Add indexed conversation minimap with viewport markers, bookmarks and note flags.
- Add previous/next user-prompt navigation and a searchable keyboard command palette.
- Add local private message annotations, note search and individual/all-note deletion; exclude notes from exports and backups.
- Preserve existing script identity, storage keys, exporter and release URLs; add navigation regression tests.

# 1.1.1 — Maintenance and update verification

- Keep userscript identity, update endpoints, preferences and runtime behavior unchanged; advance version labels for an end-to-end update test.
- Normalize text line endings with `.gitattributes` and include it in release archives.
- Extend release validation and clarify installation and recovery instructions.

# 1.1.0 — Release preparation

- Add stable-release update and download metadata, draft-release CI, release builder, contribution and issue templates.
- Retain 1.0.2 runtime behavior and storage keys.
- Proposed MIT license; no remote repository or release created.

# 1.0.2

- Persist imported tokenizer vocabulary in IndexedDB, with session-only fallback and removal control. Reject duplicate token ranks. Count whitespace-only inputs with BPE when present.
- Add optional reference-tokenizer comparison fixture (not executed here).
- Add Dark/Light/System themes, configurable dock controls, draggable/resizable dialogs and remembered geometry.
- Add local recovery snapshots, recovery download/clear actions, built-in help and expanded diagnostics.
- Reduce docking and message update work during custom wheel animation; retain existing export implementation.
- Existing four offline suites and simulated persistence fixture passed. Actual Firefox reload and official tokenizer parity remain unverified.

# Changelog

## 1.0.1 — dialog alignment
- Rebuilt settings rows using aligned grids, uniform checkbox placement, compact shortcut fields, section headings and paired action buttons.
- Aligned export preview fields and Navigator actions; added narrow-viewport layouts and independent vertical scrolling.
- Preserved all existing settings keys, element IDs and feature logic. Added responsive dialog regression coverage.

## 1.0.0 — consolidated release candidate
- Added best-effort export verification (duplicate ID checks in addition to existing scan checks), preview, range and bookmark selection, and code ZIP extraction with a manifest.
- Added named bookmarks, copy Markdown buttons, scroll-position memory, settings UI, import/export of configuration and bookmark metadata, and configurable keyboard shortcuts.
- Added compatibility diagnostics, a revised token estimation heuristic, and optional locally imported BPE vocabulary.
- Reduced repeated message-cleaning operations by caching token counts per DOM node and text revision; ignore toolkit-only mutation records and throttle scroll-driven docking updates.
- Preserved v0.2.1 empty-chat visibility, prior preferences, bookmark IDs, adaptive dock, navigation and existing export formats.
- Added installation documentation and automated offline Chromium regression fixture. Live Firefox/ChatGPT and real tokenizer parity remain unverified.

## 0.2.1
- Hide the panel and Navigator when the conversation is empty; restore visibility when messages appear.

## 0.2.0
- Navigator with search, outline, bookmarks, improved Markdown, image ZIPs and role-separated token estimates.

## 0.1.3
- Ultra-slim dock, more reliable bottom navigation and smoother wheel easing.

## 0.1.2
- Adaptive right-gutter positioning.

## 0.1.1
- Additional ChatGPT DOM layout support and diagnostics.

## 0.1.0
- Initial exports, token estimates, collapse controls, and navigation.
