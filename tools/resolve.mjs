// Pin each candidate song to one iTunes track: exact artist and title, no remix/live/cover,
// earliest release. Resumable: progress is saved to data/resolved.json after every song.
import fs from "fs";
const here = new URL(".", import.meta.url);
const cands = JSON.parse(fs.readFileSync(new URL("data/candidates.json", here)));
const outFile = new URL("data/resolved.json", here);
const done = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile)) : {};
const DELAY = 4500; // iTunes allows ~20 searches/min; stay well under it
const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
// Core title: drop "(feat. X)", "(Remastered 2009)", "(Mono)", " - 2011 Remaster" etc.
const TAG = /remaster|mono|stereo|single|album version|lp version|feat|ft\.|with |from /i;
const core = s => norm(s.replace(/\s*[\(\[]([^\)\]]*)[\)\]]/g, (m, inner) => TAG.test(inner) ? "" : m).replace(/\s+-\s+.*$/, "")).replace(/ /g, "");
const BAD_TRACK = /\b(remix|remixed|live|acoustic|karaoke|instrumental|sped|slowed|demo|cover|tribute|unplugged|stripped|orchestral|piano|lullaby|reimagined|rehearsal|take \d|alternate|outtake|re recorded|rerecorded)\b/;
const BAD_ALBUM = /\b(live|karaoke|tribute|lullaby|instrumental|unplugged|in concert|covers|piano|remixes|sessions?)\b/;
const UA = { headers: { "User-Agent": "SongTimelineGame/1.0 (hobby project)" } };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function search(term) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=50&country=US`, UA);
      if (r.status === 403 || r.status === 429) { await wait(60000); continue; }
      return (await r.json()).results || [];
    } catch { await wait(10000); }
  }
  return null;
}
for (const [title, artist, year] of cands) {
  const key = `${title}|${artist}`;
  if (done[key]) continue;
  const want = core(title), a = ` ${norm(artist).replace(/^the /, "")} `;
  const results = await search(`${artist} ${title.replace(/\(.*?\)/g, "")}`);
  if (results === null) { console.log("NETFAIL", key); continue; }
  const ok = results.filter(r => r.previewUrl && r.kind === "song"
      && ` ${norm(r.artistName)} `.includes(a)
      && core(r.trackName) === want
      && !BAD_TRACK.test(norm(r.trackName)) && !BAD_ALBUM.test(norm(r.collectionName || "")))
    .sort((x, y) => x.releaseDate.localeCompare(y.releaseDate));
  const best = ok[0];
  done[key] = { title, artist, year, ...(best
    ? { trackId: best.trackId, itunes_year: +best.releaseDate.slice(0, 4), track: best.trackName, album: best.collectionName }
    : { trackId: null }) };
  fs.writeFileSync(outFile, JSON.stringify(done, null, 1));
  const flag = !best ? "MISSING" : done[key].itunes_year !== year ? "YEAR" : "ok";
  if (flag !== "ok") console.log(flag, key, year, best ? `=> ${best.trackName} / ${best.collectionName} ${done[key].itunes_year}` : "");
  await wait(DELAY);
}
console.log("DONE", Object.keys(done).length, "of", cands.length);
