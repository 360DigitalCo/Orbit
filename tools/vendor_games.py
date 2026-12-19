#!/usr/bin/env python3
"""Builds src/games/: the 360 games collection, patched to run with no network.

Usage:
  python3 tools/vendor_games.py --games360 PATH_TO_360_CHECKOUT --three PATH_TO_THREEJS_CHECKOUT --out src/games

PATH_TO_360_CHECKOUT is a clone of https://github.com/360DigitalCo/360 (games from
its games/ folder, sounds from assets/sounds/games).
PATH_TO_THREEJS_CHECKOUT is a clone of https://github.com/mrdoob/three.js with the tags
r128, r160 and r180 fetched. The scripts are copied unmodified from those tags.

What is patched in each game page (nothing else is changed):
  - three.js, its post-processing add-ons: CDN addresses point at /_vendor/ copies.
  - Supabase client: points at /_vendor/supabase.js, an offline stand-in (leaderboards and
    accounts are unavailable offline).
  - Google Fonts <link> tags, @import rules and the Cloudflare analytics beacon are removed.
"""
import argparse, html, json, os, re, shutil, subprocess, sys

ap = argparse.ArgumentParser()
ap.add_argument('--games360', required=True)
ap.add_argument('--three', required=True)
ap.add_argument('--out', required=True)
a = ap.parse_args()

SKIP = {
    'index.html',                 # 360's own catalogue; Orbit has its own
    'dr.html',                    # needs the Rapier physics engine from a CDN, not bundled
    'STARFALL_#U03a9jar.html',    # same game as the file below, with a damaged file name
    # Reviewed and dropped: broken, unfinished, or the same game as a better file.
    'overtonight.html',           # an empty stub
    'nycdreambeta.html', 'nyc_dream.html',   # replaced by nycdream.html, which is kept in this repo (see KEEP)
    'ba.html', 'bp.html',         # byte-for-byte copies of ballarena.html
    'vrvr.html',                  # damaged text encoding; VortexRunner.html is the clean copy
    'untitledMonsterFighter.html',  # a prototype; the Remastered version is the game
    'starfallrng.html',           # replaced by Starfall RNG Ultimate
}
# The 360 site's menu, sign-in bar and custom cursor are baked into these pages and need its
# stylesheet, which is not bundled. Hide them so only the game shows.
NOCHROME = {'Blockblast.html', 'UnBlockMe.html', 'angelrng.html', 'minesweeper.html', 'spaceGlider.html'}
MS_THEME = '''<style id="orbit-ms-theme">
/* the 360 site stylesheet that normally defines these colours is not bundled */
:root{--a:#1a62e6;--br:#cdd7e8;--mut:#55607a;--mutd:#aab4c8;--txt:#1b2433;--txtd:#e8edf7}
body{background:#eef2fa;color:var(--txt);font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
body.dark{background:#121722;color:var(--txtd)}
.cell:not(.revealed){background:#fff}
body.dark .cell:not(.revealed){background:#1f2937}
</style>
<script>try{if(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)document.addEventListener('DOMContentLoaded',function(){document.body.classList.add('dark')})}catch(e){}</script>
'''
PATCHES = {
    # the live-channel variable was never declared, so launching the game threw
    'SpaceGlider-Remastered.html': [
        ('let remotePlayers = {};', 'let remotePlayers = {};\nlet netChannel = null;   /* live channel: not used by this offline copy */'),
        ('REMASTERED \u00b7 ONLINE CO-OP', 'REMASTERED \u00b7 CO-OP ONLINE, SOLO OFFLINE'),
    ],
    # the site stylesheet that defines its colours is not bundled
    'minesweeper.html': [
        ('</head>', MS_THEME + '</head>'),
    ],
}
NOCHROME_CSS = ('<style id="orbit-nochrome">.cursor-dot,.cursor-trail,.cursor-crosshair,.cursor-blob,.auth-top-right,'
                '.sidebar-toggle,.sidebar,.overlay,.settings-panel,.auth-popup,.back-btn{display:none!important}</style>\n')
RENAME = {'STARFALL_Ωjar.html': 'STARFALL_Omegajar.html'}

def git(repo, *args):
    return subprocess.run(['git', '-C', repo, *args], check=True, capture_output=True).stdout

def commit(repo):
    return git(repo, 'rev-parse', 'HEAD').decode().strip()

out = a.out
# Orbit's own completed NYC Dream (nycdream.html and nyc/) lives only in this repo, not in 360's.
KEEP = ['nycdream.html', 'nyc']
kept = {}
for k in KEEP:
    kp = os.path.join(out, k)
    if os.path.isdir(kp):
        kept[k] = shutil.copytree(kp, os.path.join('/tmp', 'orbit-keep-' + k), dirs_exist_ok=True)
    elif os.path.isfile(kp):
        shutil.copy(kp, os.path.join('/tmp', 'orbit-keep-' + k)); kept[k] = os.path.join('/tmp', 'orbit-keep-' + k)
if os.path.isdir(out):
    shutil.rmtree(out)
os.makedirs(out + '/_vendor', exist_ok=True)

src = os.path.join(a.games360, 'games')
HEAD_NOTE = ('<!-- Orbit offline copy of a 360 game (360Digital, Co., AGPL-3.0, github.com/360DigitalCo/360, commit %s). '
             'Patched by tools/vendor_games.py: CDN scripts point at /_vendor/, web fonts and analytics removed. -->\n' % commit(a.games360)[:7])

SUPA = re.compile(r'https://cdn\.jsdelivr\.net/npm/@supabase/supabase-js@[^"\'\s`]*|https://cdnjs\.cloudflare\.com/ajax/libs/supabase-js/[^"\'\s`]*')
SUBS = [
    (SUPA, '/_vendor/supabase.js'),
    (re.compile(r'https://cdnjs\.cloudflare\.com/ajax/libs/three\.js/r128/three\.min\.js'), '/_vendor/three-r128/build/three.min.js'),
    (re.compile(r'https://cdn\.jsdelivr\.net/npm/three@0\.128\.0/examples/js/'), '/_vendor/three-r128/examples/js/'),
    (re.compile(r'https://cdn\.jsdelivr\.net/npm/three@0\.160\.0/build/three\.module\.js'), '/_vendor/three-r160/build/three.module.js'),
    (re.compile(r'https://cdn\.jsdelivr\.net/npm/three@0\.160\.0/examples/jsm/'), '/_vendor/three-r160/examples/jsm/'),
    (re.compile(r'https://(?:cdn\.jsdelivr\.net/npm|unpkg\.com)/three@0\.180\.0/build/three\.module\.js'), '/_vendor/three-r180/build/three.module.js'),
    # WebGPU is an opt-in test mode in that game; it falls back to WebGL when this file is missing.
    (re.compile(r'https://cdn\.jsdelivr\.net/npm/three@0\.180\.0/build/three\.webgpu\.js'), '/_vendor/three-r180/build/three.webgpu.js'),
    (re.compile(r'<link[^>]*fonts\.g(?:oogleapis|static)\.com[^>]*>\s*', re.I), ''),
    (re.compile(r'@import\s+url\([^)]*fonts\.googleapis\.com[^)]*\)\s*;?', re.I), ''),
    (re.compile(r'<script[^>]*static\.cloudflareinsights\.com[^>]*>\s*</script>\s*', re.I), ''),
]

games = []
for name in sorted(os.listdir(src)):
    p = os.path.join(src, name)
    if not os.path.isfile(p):
        continue
    if name in SKIP:
        continue
    if not name.endswith('.html'):
        continue                                    # data.js, game.js ... were only used by NYC Dream 1.0
    text = open(p, encoding='utf-8').read()
    for rx, rep in SUBS:
        text = rx.sub(rep, text)
    m = re.search(r'<title>(.*?)</title>', text, re.S | re.I)
    title = html.unescape(m.group(1)).strip() if m else name[:-5]
    title = re.sub(r'\s*[|\-–—·•]\s*(360.*|Play.*)$', '', title).strip() or name[:-5]
    new = RENAME.get(name, name)
    for old, new in PATCHES.get(name, []):
        assert old in text, (name, old)
        text = text.replace(old, new, 1)
    if name in NOCHROME:
        text = text.replace('</head>', NOCHROME_CSS + '</head>', 1)
    # keep <!doctype> first
    dm = re.match(r'\s*<!doctype[^>]*>', text, re.I)
    text = (text[:dm.end()] + '\n' + HEAD_NOTE + text[dm.end():]) if dm else HEAD_NOTE + text
    open(os.path.join(out, new), 'w', encoding='utf-8').write(text)
    games.append({'file': new, 'title': title[:60], 'size': len(text)})

# media used by the games
snd = os.path.join(a.games360, 'assets', 'sounds', 'games')
shutil.copytree(snd, os.path.join(out, 'assets', 'sounds', 'games'), ignore=shutil.ignore_patterns('*.md'))
for f in ('favicon-32x32.png',):
    shutil.copy(os.path.join(a.games360, f), os.path.join(out, f))

# three.js, unmodified, from tags
V = out + '/_vendor'
def export(tag, path, dest):
    data = git(a.three, 'show', '%s:%s' % (tag, path))
    os.makedirs(os.path.dirname(os.path.join(V, dest)), exist_ok=True)
    open(os.path.join(V, dest), 'wb').write(data)

export('r128', 'build/three.min.js', 'three-r128/build/three.min.js')
for f in ['shaders/CopyShader.js', 'shaders/LuminosityHighPassShader.js', 'postprocessing/EffectComposer.js',
          'postprocessing/RenderPass.js', 'postprocessing/ShaderPass.js', 'postprocessing/UnrealBloomPass.js', 'postprocessing/MaskPass.js']:
    export('r128', 'examples/js/' + f, 'three-r128/examples/js/' + f)
export('r160', 'build/three.module.js', 'three-r160/build/three.module.js')
for f in ['postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/UnrealBloomPass.js',
          'postprocessing/ShaderPass.js', 'postprocessing/OutputPass.js', 'postprocessing/Pass.js', 'postprocessing/MaskPass.js',
          'shaders/CopyShader.js', 'shaders/LuminosityHighPassShader.js', 'shaders/OutputShader.js']:
    export('r160', 'examples/jsm/' + f, 'three-r160/examples/jsm/' + f)
export('r160', 'LICENSE', 'three-LICENSE')
for f in ('three.module.js', 'three.core.js'):
    export('r180', 'build/' + f, 'three-r180/build/' + f)

open(V + '/supabase.js', 'w').write('''/* Orbit offline stand-in for @supabase/supabase-js. Written for Orbit (AGPL-3.0).
   Every call succeeds with no data, so leaderboards, accounts and cloud saves are
   empty while offline and the games keep running. */
(function () {
  function reply() {
    var data = [];
    data.session = null; data.user = null; data.subscription = { unsubscribe: function () {} };
    return { data: data, error: { message: 'Offline', code: 'offline' }, count: 0, status: 0 };
  }
  function node() {
    var f = function () { return node(); };
    return new Proxy(f, {
      get: function (_t, k) {
        if (k === 'then') return function (ok) { return Promise.resolve(reply()).then(ok); };
        if (k === 'catch') return function () { return Promise.resolve(reply()); };
        if (k === 'finally') return function (fn) { try { fn(); } catch (e) {} return Promise.resolve(reply()); };
        if (k === Symbol.toPrimitive || k === 'toString') return function () { return ''; };
        return node();
      },
      apply: function () { return node(); }
    });
  }
  var client = { auth: node(), from: node, rpc: node, storage: node(), functions: node(),
    channel: function () { var c = node(); return c; }, removeChannel: function () { return Promise.resolve('ok'); },
    realtime: node() };
  window.supabase = { createClient: function () { return client; } };
})();
''')
open(V + '/README.txt', 'w').write(
    'three-r128, three-r160, three-r180: three.js (MIT, https://github.com/mrdoob/three.js), copied unmodified from the tags r128, r160 and r180.\n'
    'three-LICENSE: its licence.\nsupabase.js: an offline stand-in written for Orbit, not the Supabase library.\n')

games.sort(key=lambda g: g['title'].lower())

for k, tmp in kept.items():
    dst = os.path.join(out, k)
    if os.path.isdir(tmp):
        shutil.copytree(tmp, dst)
    else:
        shutil.copy(tmp, dst)
# Orbit's own catalogue page (tools/build_games_index.py lists what is on it)
subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'build_games_index.py'), out], check=True)
tags = {t: git(a.three, 'rev-parse', t + '^{commit}').decode().strip() for t in ('r128', 'r160', 'r180')}
json.dump({'games': games, 'commit_360': commit(a.games360), 'threejs_tags': tags}, open(out + '/_vendor/sources.json', 'w'), indent=1)
print('games:', len(games))
