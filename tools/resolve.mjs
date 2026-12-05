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
const BAD_ALBUM = /\b(live|karaoke|tribute|lullaby|instrumental|unplugged|in concert|covers|piano|remixes|sessions?|sped|slowed|plays|performs|broadway|cast recording)\b/;
// Compilations often carry made-up release dates and sometimes re-recordings, so the
// artist's own album is preferred over hits collections and various-artists sets.
const COMPILATION = /\b(greatest|hits|best of|very best|collection|singles|essential|anthology|masters|gold|retrospective|definitive|ultimate|story|years|now that s what|rock the train|box|complete)\b/;
const isComp = r => /various/i.test(r.collectionArtistName || "") || COMPILATION.test(norm(r.collectionName || ""));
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
const lead = s => norm(s).replace(/^the /, "");
// The listed artist must lead the iTunes artist ("Queen & David Bowie" is fine,
// "Singles plays Pearl Jam" is not).
const artistOk = (r, artist) => ` ${lead(r.artistName)} `.startsWith(` ${lead(artist)} `);
const pickFrom = (results, want, artist) => results.filter(r => r.previewUrl && r.kind === "song"
    && artistOk(r, artist) && core(r.trackName) === want
    && !BAD_TRACK.test(norm(r.trackName)) && !BAD_ALBUM.test(norm(r.collectionName || "")))
  .sort((x, y) => (isComp(x) - isComp(y)) || x.releaseDate.localeCompare(y.releaseDate));
// Some originals never show up in plain search, but are listed in the artist's own catalog.
const catalogs = new Map();
async function catalog(artist) {
  if (catalogs.has(artist)) return catalogs.get(artist);
  let songs = [];
  try {
    const a = (await (await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(artist)}&entity=musicArtist&limit=5&country=US`, UA)).json()).results
      .find(x => lead(x.artistName) === lead(artist));
    await wait(DELAY);
    if (a) songs = (await (await fetch(`https://itunes.apple.com/lookup?id=${a.artistId}&entity=song&limit=200&country=US`, UA)).json()).results.filter(x => x.wrapperType === "track");
    await wait(DELAY);
  } catch {}
  catalogs.set(artist, songs);
  return songs;
}
for (const [title, artist, year] of cands) {
  const key = `${title}|${artist}`;
  if (done[key]) continue;
  const want = core(title), a = ` ${norm(artist).replace(/^the /, "")} `;
  const results = await search(`${artist} ${title.replace(/\(.*?\)/g, "")}`);
  if (results === null) { console.log("NETFAIL", key); continue; }
  let ok = pickFrom(results, want, artist);
  if (!ok.length || ok.every(isComp)) {
    const more = pickFrom(await catalog(artist), want, artist);
    if (more.length && (!ok.length || !isComp(more[0]))) ok = more;
  }
  const best = ok[0];
  done[key] = { title, artist, year, ...(best
    ? { trackId: best.trackId, itunes_year: +best.releaseDate.slice(0, 4), track: best.trackName, album: best.collectionName, compilation: isComp(best),
        others: ok.slice(1, 4).map(r => `${r.trackName} / ${r.collectionName} ${r.releaseDate.slice(0, 4)}`) }
    : { trackId: null }) };
  fs.writeFileSync(outFile, JSON.stringify(done, null, 1));
  const flag = !best ? "MISSING" : done[key].itunes_year !== year ? "YEAR" : "ok";
  if (flag !== "ok") console.log(flag, key, year, best ? `=> ${best.trackName} / ${best.collectionName} ${done[key].itunes_year}` : "");
  await wait(DELAY);
}
console.log("DONE", Object.keys(done).length, "of", cands.length);
