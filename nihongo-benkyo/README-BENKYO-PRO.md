# Benkyo Pro · Journey 2.0

A new mobile-first Japanese study experience using the unchanged Nihongo Benkyo 20-lesson curriculum. The private hosted copy lives at /pro/ and is independent of the original root app.

- Journey: 80 study steps (four per lesson), daily XP goal, active-day streak, individual completion.
- Immediate feedback in five- or eight-question rounds: meaning, reverse vocabulary, missing word and movable sentence tiles.
- Practice: focused rounds and a mistake deck; failed questions are retained for review.
- Library: all lesson vocabulary including related forms, example sentences, grammar, exercises, original PDFs and English reveal.
- Progress: XP, activity history, known words and per-lesson completion. Prior Pro known vocabulary and compatible review history migrate on first launch. New stage completion is independent; it is not fabricated from older rounds.
- Settings: rōmaji, daily goal, progress import/export, optional PDF downloads and automatic updates.
- Offline: atomic service-worker update, separate app cache and storage namespace. Original app data and files are not modified.

## Run
From the repository root:
```sh
python3 -m http.server 8080 --directory nihongo-benkyo
node --check nihongo-benkyo/app.js
node nihongo-benkyo/tests/test-journey.cjs
node nihongo-benkyo/tests/test-offline.cjs
```
Tests use real curriculum with simulated DOM, browser storage, and service-worker network/cache. Physical device rendering needs separate verification.
