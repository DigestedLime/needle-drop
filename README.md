# Needle Drop

A rock and indie timeline game, from 1950s rock'n'roll to today. Hear a song, then drop it into the right spot on your timeline.

- **Daily**: the same 8 songs for everyone each day, with a shareable result.
- **Endless**: keep going until you've missed 3.

Plain HTML/JS with no build step. Each song is pinned to its original recording on iTunes, and previews come from the public iTunes API.

Song list: `tools/data/candidates.json` → `node tools/resolve.mjs` → `python3 tools/build_songs.py` → `songs.js`.

Play: https://www.akiratakaki.com/needle-drop/

Sister game: [Since '08](https://www.akiratakaki.com/since-08/), for songs from 2008 onward.
