#!/usr/bin/env python3
"""Writes src/games/index.html, Orbit's own games page, from the games that are in src/games.

  python3 tools/build_games_index.py [src/games]

Every game needs a line in CATALOGUE. A game with no line is left off the page and reported,
so nothing unreviewed ends up in the library.
"""
import html, os, sys

GENRES = [
    ('action', 'Action', 24),
    ('arcade', 'Arcade', 38),
    ('racing', 'Racing', 8),
    ('puzzle', 'Puzzle', 150),
    ('strategy', 'Strategy', 120),
    ('roll', 'Roll and collect', 285),
    ('cozy', 'Sim and cozy', 205),
    ('horror', 'Horror', 345),
]
# one SVG path set per genre, 24x24, drawn with a 1.7 stroke
GLYPH = {
    'action': '<path d="M4 20 14 10M14 10l1-4 4-2-2 4-4 1zM6 14l4 4M3 21l2-2"/>',
    'arcade': '<path d="M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z"/>',
    'racing': '<path d="M5 21V4M5 5h13l-2.5 3.5L18 12H5"/>',
    'puzzle': '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M13 16.5h7M16.5 13v7"/>',
    'strategy': '<path d="M12 3 4 7v5c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V7z"/><path d="M9 12l2 2 4-4"/>',
    'roll': '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    'cozy': '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    'horror': '<path d="M12 3a7 7 0 0 0-7 7v11l3-2 2 2 2-2 2 2 2-2 3 2V10a7 7 0 0 0-7-7z"/><circle cx="9.5" cy="10.5" r="1" fill="currentColor"/><circle cx="14.5" cy="10.5" r="1" fill="currentColor"/>',
}
# file: (title, genre, one line)
CATALOGUE = {
    '360Drift.html': ('360 Drift', 'racing', 'Voxel racing on a handful of tracks, against a rival or the clock.'),
    '360Fish.html': ('360 Fish', 'cozy', 'Cast a line, catch rare creatures and work your way down to the trench.'),
    'airsoft.html': ('Airsoft: The Long Field', 'action', 'Team airsoft on large outdoor maps, with a loadout you build.'),
    'angelrng.html': ('Angel RNG', 'roll', 'Roll, level up and bend the odds.'),
    'ApexRunner.html': ('Apex Runner', 'racing', 'Win races, earn money and upgrade your car.'),
    'backyardtag.html': ('Backyard Tag', 'action', 'Tag with power-ups. Survive 90 seconds or hunt the rest.'),
    'ballarena.html': ('Ball Arena', 'arcade', 'Pick a class, spend your stat points and fight in an arena.'),
    'BlitzTowerDefense.html': ('Balloon Blitz TD', 'strategy', 'Tower defence against waves of balloons.'),
    'BlockWars.html': ('Blockwars', 'action', 'Blocky bed wars and fireball fights, solo or with bots.'),
    'Blockblast.html': ('Block Blast', 'puzzle', 'Drag pieces onto the grid and blast full rows and columns.'),
    'CQBSIM.html': ('CQB Sim', 'action', 'Close-quarters battle simulator with a deploy and training menu.'),
    'CyberBreaker.html': ('CyberBreaker', 'puzzle', 'Route a packet from source to target through a network.'),
    'epochera.html': ('EpochEra Ultimate', 'action', 'Neon action game. Press Space to start.'),
    'examination.html': ('Examination: WE-30', 'action', 'Recover three data drives in an irradiated facility, then escape.'),
    'FlagRush.html': ('Flag Rush', 'action', 'Blocky capture the flag, four against four.'),
    'hellsector.html': ('Hellsector', 'action', 'Survive hostile machines and find the way out.'),
    'jjkrng.html': ('JJK RNG', 'roll', 'Roll for cursed techniques and domains.'),
    'megastore.html': ('Mega Store: Overnight', 'horror', 'Peaceful days, deadly nights. Survive as long as you can.'),
    'MetroRush.html': ('Metro Rush', 'arcade', 'Endless runner on the tracks. Change lanes, jump, slide.'),
    'NightfallRNG.html': ('Nightfall RNG', 'roll', 'Collect card sets, run a factory and play the market.'),
    'nycdream.html': ('NYC Dream', 'cozy', 'Build a life in New York: jobs, stocks, housing, a city map and streets to walk.'),
    'StarBlasted.html': ('OG Starblast', 'arcade', 'Top-down space shooter, wave after wave.'),
    'PenguinKnockout.html': ('Penguin Knockout', 'arcade', 'Aim, set your power and launch rivals off the ice.'),
    'spaceGlider.html': ('Space Glider', 'arcade', 'The original: dodge, shoot and level up in open space.'),
    'SpaceGlider-Remastered.html': ('Space Glider Remastered', 'arcade', 'Red against blue, wave after wave. Co-op online, solo offline.'),
    'minesweeper.html': ('Minesweeper', 'puzzle', 'The classic. Easy, medium, hard, daily and custom boards.'),
    'SpaceGlider2.html': ('Space Glider 2', 'arcade', 'A new flight beyond the map.'),
    'starfallrngultimate.html': ('Starfall RNG Ultimate', 'roll', 'A roll wheel, quests, ascension and a shop.'),
    'StarFallRoyale.html': ('Starfall Royale', 'action', 'Drop in, loot up and outlast the storm.'),
    'STARFALL_Omegajar.html': ('Starfall Ω', 'puzzle', 'Light the constellation lock. Read the logs for the pattern.'),
    'stargazer.html': ('Stargazer', 'cozy', 'A cozy astronomy game about quiet nights and warm tea.'),
    'TheBackrooms.html': ('The Backrooms: Level 0', 'horror', 'You missed a step and something is wrong.'),
    'TheftCity.html': ('TheftCity', 'action', 'Open-world crime in a city that never sleeps.'),
    'UnwantedProblems.html': ('Trolley Problem: The Game', 'puzzle', 'A pixel ethics simulator across 48 levels.'),
    'UnBlockMe.html': ('Unblock', 'puzzle', 'Slide the bars until the red block has a clear lane out.'),
    'untitledMonsterFighter-Remastered.html': ('Untitled Monster Fighter', 'action', 'Wave fighter with a weapon forge between rounds.'),
    'VortexRunner.html': ('Vortex Runner', 'arcade', 'Chase, anchor and survive. Online co-op.'),
}

def main(d):
    have = sorted(f for f in os.listdir(d) if f.endswith('.html') and f != 'index.html')
    for f in have:
        if f not in CATALOGUE:
            print('not on the page (no CATALOGUE line):', f)
    for f in CATALOGUE:
        if f not in have:
            print('missing file:', f)
    games = sorted(((v[0], f, v[1], v[2]) for f, v in CATALOGUE.items() if f in have), key=lambda g: g[0].lower())
    e = lambda s: html.escape(s, quote=True)
    hue = {k: h for k, _, h in GENRES}
    cards = '\n'.join(
        '    <a class="g" href="%s" data-k="%s" data-t="%s"><span class="tile" style="--h:%d"><svg viewBox="0 0 24 24" aria-hidden="true">%s</svg></span>'
        '<span class="tx"><b>%s</b><span>%s</span></span></a>' % (e(f), k, e((t + ' ' + b).lower()), hue[k], GLYPH[k], e(t), e(b))
        for t, f, k, b in games)
    chips = ''.join('<button class="chip" data-k="%s">%s</button>' % (k, n) for k, n, _ in GENRES if any(g[2] == k for g in games))
    page = TEMPLATE.replace('__CARDS__', cards).replace('__CHIPS__', chips).replace('__COUNT__', str(len(games)))
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(page)
    print(len(games), 'games on the page')

TEMPLATE = r'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Games</title>
<!-- Orbit's offline games library. Written for Orbit (AGPL-3.0); generated by tools/build_games_index.py. The games are from github.com/360DigitalCo/360 by 360Digital, Co. -->
<style>
  :root { --strip:#dee6f3; --paper:#fff; --field:#eef2fa; --line:#cdd7e8; --ink:#1b2433; --soft:#55607a; --faint:#8a94a8; --accent:#1a62e6; --accent-soft:rgba(26,98,230,.12); --on-accent:#fff; --shadow:0 6px 22px rgba(16,32,70,.12); --l:46%; }
  @media (prefers-color-scheme: dark) { :root { --strip:#121722; --paper:#1f2735; --field:#141a26; --line:#2c3649; --ink:#e8edf7; --soft:#aab4c8; --faint:#7a859b; --accent:#6fa3ff; --accent-soft:rgba(111,163,255,.16); --on-accent:#0b1220; --shadow:0 6px 22px rgba(0,0,0,.45); --l:58%; } }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--strip); color:var(--ink); font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif; }
  .wrap { max-width:1040px; margin:0 auto; padding:40px 24px 64px; }
  header { display:flex; align-items:flex-end; justify-content:space-between; gap:16px; flex-wrap:wrap; margin-bottom:22px; }
  h1 { margin:0; font-size:30px; letter-spacing:-.02em; line-height:1.1; }
  .sub { margin:6px 0 0; color:var(--soft); }
  .search { position:relative; flex:1 1 260px; max-width:360px; }
  .search svg { position:absolute; left:14px; top:50%; width:16px; height:16px; margin-top:-8px; stroke:var(--faint); fill:none; stroke-width:1.7; stroke-linecap:round; }
  input { width:100%; height:42px; padding:0 16px 0 40px; border:2px solid transparent; border-radius:21px; outline:none; background:var(--paper); color:inherit; font:inherit; box-shadow:var(--shadow); }
  input:focus { border-color:var(--accent); }
  .chips { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:20px; }
  .chip { border:1px solid var(--line); background:var(--paper); color:var(--soft); height:32px; padding:0 14px; border-radius:16px; font:inherit; font-weight:600; cursor:pointer; }
  .chip:hover { border-color:var(--accent); color:var(--ink); }
  .chip[aria-pressed="true"] { background:var(--accent); border-color:var(--accent); color:var(--on-accent); }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:12px; }
  .g { display:flex; align-items:center; gap:14px; padding:12px 14px 12px 12px; border:1px solid var(--line); border-radius:16px; background:var(--paper); color:inherit; text-decoration:none; min-width:0; transition:transform .15s,border-color .15s,box-shadow .15s; }
  .g:hover,.g:focus-visible { transform:translateY(-2px); border-color:var(--accent); box-shadow:var(--shadow); outline:none; }
  .tile { width:52px; height:52px; border-radius:14px; flex:none; display:flex; align-items:center; justify-content:center; color:#fff; background:linear-gradient(145deg,hsl(var(--h),62%,var(--l)),hsl(calc(var(--h) + 24),60%,calc(var(--l) - 12%))); }
  .tile svg { width:26px; height:26px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; }
  .tx { display:flex; flex-direction:column; min-width:0; }
  .tx b { font-weight:650; font-size:15px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .tx span { color:var(--soft); font-size:12.5px; line-height:1.35; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  .none { display:none; padding:48px; text-align:center; color:var(--faint); }
  .foot { margin-top:30px; color:var(--soft); font-size:13px; }
  a { color:var(--accent); }
  @media (max-width:520px) { .wrap { padding:24px 16px 48px; } .grid { grid-template-columns:1fr; } }
  @media (prefers-reduced-motion: reduce) { .g { transition:none; } .g:hover { transform:none; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div><h1>Games</h1><p class="sub">__COUNT__ games from 360, built into Orbit. They run with no internet connection.</p></div>
    <label class="search"><svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/></svg><input id="q" type="search" placeholder="Search games" aria-label="Search games" autocomplete="off" spellcheck="false" autofocus></label>
  </header>
  <div class="chips" id="chips"><button class="chip" data-k="" aria-pressed="true">All</button>__CHIPS__</div>
  <div class="grid" id="grid">
__CARDS__
  </div>
  <div class="none" id="none">No game matches.</div>
  <p class="foot">Leaderboards, accounts and cloud saves need the internet and are unavailable here, and web fonts fall back to your system fonts. More games and the online features are at <a href="https://360-search.com/games" target="_blank" rel="noopener">360-search.com/games</a>.</p>
</div>
<script>
  var q = document.getElementById('q'), none = document.getElementById('none'), kind = '';
  var cards = Array.prototype.slice.call(document.querySelectorAll('.g')), chips = Array.prototype.slice.call(document.querySelectorAll('.chip'));
  function apply() {
    var t = q.value.trim().toLowerCase(), n = 0;
    cards.forEach(function (c) {
      var show = (!kind || c.dataset.k === kind) && (!t || c.dataset.t.indexOf(t) >= 0);
      c.style.display = show ? '' : 'none'; if (show) n++;
    });
    none.style.display = n ? 'none' : 'block';
  }
  q.addEventListener('input', apply);
  chips.forEach(function (c) { c.addEventListener('click', function () {
    kind = c.dataset.k; chips.forEach(function (x) { x.setAttribute('aria-pressed', x === c ? 'true' : 'false'); }); apply();
  }); });
</script>
</body>
</html>
'''

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'games'))
