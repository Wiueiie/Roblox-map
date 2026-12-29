// Node 18+ ไม่ต้องติดตั้งแพ็กเกจ: node server.js
const http = require('http'), fs = require('fs'), crypto = require('crypto');
const SID = crypto.randomUUID(), sleep = ms => new Promise(r => setTimeout(r, ms));
const Q = {
  horror:['horror','scary','doors'], rpg:['rpg','adventure','dungeon'], obby:['obby','parkour','tower obby'],
  tycoon:['tycoon','simulator','clicker'], fps:['fps','shooter','fighting'], social:['roleplay','hangout','city rp'],
  anime:['anime','anime simulator','anime fighting'], td:['tower defense','anime defense'], survival:['survival','zombie','99 nights'],
  solo:['story','single player'], duo:['2 player','duo'], group:['friends','team'], meet:['hangout chat','party'],
  coop:['co-op','puzzle','escape'], chill:['chill','showcase','photo'], gacha:['gacha','rng'],
  pvp:['pvp','battlegrounds'], plot:['story game','chapter'], voice:['voice chat','mic up']
};
let games = new Map(), done = false, started = 0;

async function get(url) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (r.ok) return r.json();
    if (r.status !== 429) throw new Error('Roblox ' + r.status);
    await sleep(3000 * (i + 1));
  }
  throw new Error('rate limited');
}

async function crawl() {
  started = Date.now(); done = false;
  const next = new Map();
  for (let page = 0, tokens = {}; page < 4; page++) {
    for (const [tag, words] of Object.entries(Q)) for (const w of words) {
      if (page && !tokens[w]) continue;
      try {
        const d = await get(`https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(w)}&sessionId=${SID}&pageType=all&pageToken=${encodeURIComponent(tokens[w] || '')}`);
        tokens[w] = d.nextPageToken;
        for (const g of (d.searchResults || []).flatMap(s => s.contents || [])) {
          if (!g.universeId || !g.rootPlaceId) continue;
          const v = g.totalUpVotes + g.totalDownVotes;
          const x = next.get(g.universeId) || { u: g.universeId, p: g.rootPlaceId, n: g.name, c: g.creatorName,
            d: (g.description || '').slice(0, 300), live: g.playerCount || 0, like: v ? Math.round(g.totalUpVotes * 100 / v) : null, t: [] };
          if (!x.t.includes(tag)) x.t.push(tag);
          next.set(g.universeId, x);
          if (!games.has(g.universeId)) games.set(g.universeId, x);
        }
      } catch (e) { console.log(w, e.message); }
      await sleep(350);
    }
  }
  if (next.size) games = next;
  done = true;
  console.log('maps:', games.size);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (body, type = 'application/json', code = 200) => {
    res.writeHead(code, { 'content-type': type + '; charset=utf-8' }); res.end(body);
  };
  try {
    const ids = (url.searchParams.get('ids') || '').split(',').filter(s => /^\d+$/.test(s)).slice(0, 50).join(',');
    if (url.pathname === '/api/games') {
      if (done && Date.now() - started > 600000) crawl();
      return send(JSON.stringify({ done, games: [...games.values()] }));
    }
    if (url.pathname === '/api/thumbs' && ids) {
      const d = await get(`https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${ids}&countPerUniverse=1&defaults=true&size=768x432&format=Png`);
      return send(JSON.stringify(Object.fromEntries(d.data.map(x => [x.universeId, x.thumbnails?.[0]?.imageUrl]))));
    }
    if (url.pathname === '/api/game' && ids) {
      const d = await get(`https://games.roblox.com/v1/games?universeIds=${ids}`);
      return send(JSON.stringify(d.data[0] || {}));
    }
    if (url.pathname === '/') return send(fs.readFileSync(__dirname + '/index.html'), 'text/html');
    send('{}', 'application/json', 404);
  } catch (e) { send(JSON.stringify({ error: e.message }), 'application/json', 502); }
}).listen(process.env.PORT || 3000, () => { console.log('http://localhost:' + (process.env.PORT || 3000)); crawl(); });
