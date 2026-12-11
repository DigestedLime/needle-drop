// Plays the game headlessly with a stubbed DOM and iTunes API.
// Usage: node tools/smoke_test.cjs   (run from the repo root)
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptAt = html.indexOf("<script>") + 8;
const code = html.slice(scriptAt, html.indexOf("</script>", scriptAt))
  .replace('const audio = $("audio");', "const audio = { pause() {}, play: () => Promise.resolve() };");
const storageKey = (code.match(/localStorage\.getItem\("([a-z0-9]+-daily)"\)/) || [])[1];

const el = () => ({ classList: { toggle() {}, add() {}, remove() {} }, style: {}, innerHTML: "", append() {},
  querySelector: () => el(), scrollIntoView() {}, hidden: false, textContent: "", disabled: true });
const els = {};
global.document = { getElementById: id => (els[id] ||= el()), createElement: () => el() };
global.localStorage = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = String(v); } };
global.setTimeout = f => (Promise.resolve().then(f), 0); // retries happen instantly
let calls = 0, broken = null;
global.fetch = async url => {
  calls++;
  const ids = url.match(/id=([\d,]+)/)[1].split(",").map(Number);
  return { json: async () => ({ results: ids.map(id => ({ trackId: id, previewUrl: id === broken ? undefined : "p" + id, artworkUrl100: "a" })) }) };
};
global.window = global;
require(path.join(root, "songs.js"));

let failed = false;
const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
const tick = () => new Promise(r => setImmediate(r));

eval(code + `
const playPerfectly = () => {
  while (state.current) {
    const y = state.current.year;
    let g = state.placed.findIndex(p => p.year >= y);
    if (g < 0) g = state.placed.length;
    place(g);
  }
};
(async () => {
  check(SONGS.every(s => s.length === 4 && Number.isInteger(s[3])), SONGS.length + " songs, all pinned to a track id");
  for (let i = 0; i < 20; i++) await tick();
  check(calls === 1, "daily deck loads in one request (" + calls + ")");

  localStorage.d = {}; cache.clear(); calls = 0;
  broken = dailyDeck()[1].trackId;
  start("daily");
  for (let i = 0; i < 40; i++) await tick();
  check(state.current.trackId !== broken, "song with no preview is swapped for a spare");

  playPerfectly();
  check(state.results.filter(Boolean).length === 8, "perfect daily run scores 8/8");
  check(state.placed.every((p, i, a) => !i || a[i - 1].year <= p.year), "timeline stays in year order");

  const played = JSON.parse(localStorage.getItem("${storageKey}")).played;
  start("daily");
  const replayed = state.placed.filter(p => p.res !== "anchor").map(p => p.trackId);
  check(JSON.stringify(replayed.sort()) === JSON.stringify(played.slice().sort()), "finished daily restores after reload");
  const old = JSON.parse(localStorage.getItem("${storageKey}"));
  localStorage.setItem("${storageKey}", JSON.stringify({ ...old, played: [...old.played.slice(1), 123] }));
  start("daily");
  check(!!state.current && state.results.length === 0, "a saved day that names a removed song starts fresh");

  start("endless");
  let n = 0;
  while (state.current && n < 500) { place(0); n++; }
  check(state.lives === 0 && n < 500, "endless ends after 3 misses");
  process.exit(failed ? 1 : 0);
})();
`);
