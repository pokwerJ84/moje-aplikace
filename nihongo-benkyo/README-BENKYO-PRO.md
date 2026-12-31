# Benkyo Pro

A mobile-first Japanese study app, redesigned from Nihongo Benkyo. This branch is the source of the separate Pro edition. The private Cloudflare deployment can serve it under /pro/ alongside the unchanged original edition.

## Study
- Start a guided 12-question study round from any of the 20 lessons: Words, Understand, Practice, Build.
- Jump directly into any stage, browse the full vocabulary, grammar and sentences, or open the original lesson materials.
- Use the Builder for daily practice, tap/drag sentence ordering, blanks, conjugation and conversations.
- Review difficult items and inspect weekly practice and mastery.

All application resources and curriculum are local-first. After the first successful load on HTTPS (or localhost), the service worker caches the app and lesson pack; the PDFs can be downloaded separately. Progress is stored locally, and Settings supports exporting and merging progress JSON files from either edition. Pro has its own local storage namespace, lesson database, service-worker cache and app scope, so the original edition stays untouched even when served on the same origin. To transfer study progress, export it from the original edition and import it in Pro.

## Local use
From the repository root, serve the app with a local HTTP server:

```sh
python3 -m http.server 8080 --directory nihongo-benkyo
```

Open http://localhost:8080 in a browser. A hosted copy should remain behind appropriate access protection if the materials are intended for private use.

## Tests
From the repository root:

```sh
node --check nihongo-benkyo/app.js
node nihongo-benkyo/tests/test-app.cjs
node nihongo-benkyo/tests/test-offline.cjs
node nihongo-benkyo/tests/test-sticky.cjs
```

The application tests use the real lesson pack with a simulated DOM; offline tests use a simulated service worker cache and network. They do not replace testing physical devices.
