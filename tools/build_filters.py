#!/usr/bin/env python3
"""Build Orbit's bundled filter data from open-source filter lists.

Usage (run with -I so the interpreter ignores the current directory):

    python3 -I tools/build_filters.py \
        --easylist  path/to/easylist/easylist \
        --uassets   path/to/uBlockOrigin/uAssets \
        --clearurls path/to/ClearURLs/Rules \
        --out       src/filters

The lists are third-party data. This script only reads plain host rules and
plain CSS element-hiding rules from them; it never runs anything they contain.
Everything written to --out is derived from, or copied unmodified from, the
projects credited in CREDITS.md and in sources.json.
"""
import argparse
import datetime
import json
import os
import re
import shutil
import subprocess
import sys

HOST_RE = re.compile(r'^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
NET_RULE_RE = re.compile(r'^(@@)?\|\|([^/^$|*]+)\^(\|)?(?:\$(.*))?$')

# Option tokens that do not change which requests a host rule applies to.
NEUTRAL = {'important', 'all'}
THIRD = {'third-party', '3p'}
# Option tokens for request kinds Orbit cannot see from inside a page.
SCRIPTY = {'script', 'xmlhttprequest', 'xhr', 'ping', 'subdocument', 'frame'}
UNSEEN = {'popup', 'document', 'doc', 'font', 'websocket', 'webrtc',
          'elemhide', 'generichide', 'genericblock', 'specifichide', 'inline-script',
          'inline-font'}

BAD_SELECTOR_RE = re.compile(
    r':(-abp-|has-text|contains|matches-|xpath|upward|remove|style|min-text|'
    r'watch-attr|others|nth-ancestor|-ext-|if|if-not|is\()|\+js\(|[{};<]|\\$')


STATS = {'typed_rules_skipped': 0}


def read_lines(path):
    with open(path, encoding='utf-8', errors='ignore') as f:
        for line in f:
            yield line.rstrip('\r\n')


def parse_network(lines, block_all, block_3p, allow):
    for line in lines:
        if not line or line[0] in '!#[' or line.startswith('%'):
            continue
        m = NET_RULE_RE.match(line)
        if not m:
            continue
        is_allow, host, _, opts = m.group(1), m.group(2).lower(), m.group(3), m.group(4)
        if not HOST_RE.match(host):
            continue
        third = False
        types = set()
        skip = False
        if opts:
            for tok in opts.split(','):
                tok = tok.strip().lower()
                if not tok:
                    continue
                if tok in THIRD:
                    third = True
                elif tok in NEUTRAL:
                    pass
                elif tok.startswith('~') or '=' in tok:
                    # ~third-party, domain=, redirect=, removeparam=, csp=, ... too specific
                    skip = True
                    break
                elif tok in ('badfilter', 'match-case', 'header', 'replace'):
                    skip = True
                    break
                else:
                    types.add(tok)
        if skip:
            continue
        if types and not is_allow:
            # The rule only applies to some kinds of request. Orbit checks a host
            # for every request, so only rules that target scripts, XHR, pings or
            # frames are kept: hosts blocked for those are tracking and ad
            # servers. Image-only and similar rules are left out rather than
            # risk breaking sites.
            if (types & UNSEEN) or not (types & SCRIPTY):
                STATS['typed_rules_skipped'] += 1
                continue
        if types and is_allow and types <= UNSEEN:
            continue
        if is_allow:
            allow.add(host)
        elif third:
            block_3p.add(host)
        else:
            block_all.add(host)


def split_cosmetic(line):
    """Return (domains, is_exception, selector) for a plain cosmetic rule, else None."""
    for sep, exc in (('#@#', True), ('##', False)):
        i = line.find(sep)
        if i >= 0:
            domains = line[:i]
            sel = line[i + len(sep):].strip()
            return domains, exc, sel
    return None


def parse_cosmetic(lines, generic, generic_exc, site):
    for line in lines:
        if not line or line[0] in '![' or line.startswith('%'):
            continue
        if '#?#' in line or '#$#' in line or '#%#' in line or '#@$#' in line or '#@?#' in line:
            continue
        parsed = split_cosmetic(line)
        if not parsed:
            continue
        domains, exc, sel = parsed
        if not sel or BAD_SELECTOR_RE.search(sel) or len(sel) > 300:
            continue
        if not domains:
            (generic_exc if exc else generic).add(sel)
            continue
        if exc:
            continue
        doms = [d.strip().lower() for d in domains.split(',') if d.strip()]
        if any(d.startswith('~') or '*' in d or not HOST_RE.match(d) for d in doms):
            continue
        for d in doms:
            site.setdefault(d, set()).add(sel)


def git_head(path):
    try:
        out = subprocess.run(['git', '-C', path, 'rev-parse', 'HEAD'],
                             capture_output=True, text=True, timeout=20)
        return out.stdout.strip() or 'unknown'
    except Exception:
        return 'unknown'


def write_lines(path, items):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        for it in items:
            f.write(it + '\n')


def write_css(path, selectors):
    # One rule per selector: a selector the engine rejects must not take
    # the rest of a rule down with it.
    write_lines(path, ('%s{display:none!important}' % s for s in sorted(selectors)))


def write_site(path, site):
    rows = []
    for dom in sorted(site):
        for sel in sorted(site[dom]):
            rows.append('%s\t%s' % (dom, sel))
    write_lines(path, rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--easylist', required=True)
    ap.add_argument('--uassets', required=True)
    ap.add_argument('--clearurls', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    el, ub, cu, out = a.easylist, a.uassets, a.clearurls, a.out
    os.makedirs(out, exist_ok=True)

    def p(*parts):
        return os.path.join(*parts)

    # ---- network (host) rules ------------------------------------------------
    block_all, block_3p, allow = set(), set(), set()
    net_files = [
        p(el, 'easylist', 'easylist_adservers.txt'),
        p(el, 'easylist', 'easylist_general_block.txt'),
        p(el, 'easylist', 'easylist_thirdparty.txt'),
        p(el, 'easylist', 'easylist_allowlist.txt'),
        p(el, 'easyprivacy', 'easyprivacy_trackingservers.txt'),
        p(el, 'easyprivacy', 'easyprivacy_trackingservers_general.txt'),
        p(el, 'easyprivacy', 'easyprivacy_trackingservers_thirdparty.txt'),
        p(el, 'easyprivacy', 'easyprivacy_trackingservers_international.txt'),
        p(el, 'easyprivacy', 'easyprivacy_trackingservers_mining.txt'),
        p(el, 'easyprivacy', 'easyprivacy_trackingservers_notifications.txt'),
        p(el, 'easyprivacy', 'easyprivacy_thirdparty.txt'),
        p(el, 'easyprivacy', 'easyprivacy_allowlist.txt'),
        p(ub, 'filters', 'filters.txt'),
        p(ub, 'filters', 'privacy.txt'),
        p(ub, 'filters', 'badware.txt'),
        p(ub, 'filters', 'unbreak.txt'),
        p(ub, 'filters', 'quick-fixes.txt'),
    ]
    for f in net_files:
        if os.path.exists(f):
            parse_network(read_lines(f), block_all, block_3p, allow)
        else:
            print('warning: missing', f, file=sys.stderr)
    block_3p -= block_all
    block_all -= allow
    block_3p -= allow

    # ---- cosmetic rules: ads and trackers -------------------------------------
    g, gx, site = set(), set(), {}
    cos_files = [
        p(el, 'easylist', 'easylist_general_hide.txt'),
        p(el, 'easylist', 'easylist_specific_hide.txt'),
        p(el, 'easyprivacy', 'easyprivacy_specific.txt'),
        p(el, 'easylist', 'easylist_allowlist_general_hide.txt'),
        p(ub, 'filters', 'filters.txt'),
        p(ub, 'filters', 'privacy.txt'),
        p(ub, 'filters', 'unbreak.txt'),
    ]
    for f in cos_files:
        if os.path.exists(f):
            parse_cosmetic(read_lines(f), g, gx, site)
        else:
            print('warning: missing', f, file=sys.stderr)
    g -= gx

    # ---- cosmetic rules: cookie and consent banners ----------------------------
    cg, cgx, csite = set(), set(), {}
    ck = p(el, 'easylist_cookie')
    cookie_files = [
        p(ck, 'easylist_cookie_general_hide.txt'),
        p(ck, 'easylist_cookie_specific_hide.txt'),
        p(ck, 'easylist_cookie_international_specific_hide.txt'),
        p(ck, 'easylist_cookie_allowlist_general_hide.txt'),
        p(ub, 'filters', 'annoyances-cookies.txt'),
    ]
    for f in cookie_files:
        if os.path.exists(f):
            parse_cosmetic(read_lines(f), cg, cgx, csite)
        else:
            print('warning: missing', f, file=sys.stderr)
    cg -= cgx

    # ---- write outputs ----------------------------------------------------------
    write_lines(p(out, 'block_all.txt'), sorted(block_all))
    write_lines(p(out, 'block_3p.txt'), sorted(block_3p))
    write_lines(p(out, 'allow.txt'), sorted(allow))
    write_css(p(out, 'hide_generic.css'), g)
    write_site(p(out, 'hide_site.tsv'), site)
    write_css(p(out, 'cookie_generic.css'), cg)
    write_site(p(out, 'cookie_site.tsv'), csite)
    shutil.copyfile(p(cu, 'data.min.json'), p(out, 'clearurls.json'))

    # ---- provenance -------------------------------------------------------------
    sources = {
        'generated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d'),
        'lists': [
            {
                'name': 'EasyList and EasyPrivacy',
                'authors': 'The EasyList authors and maintainers',
                'url': 'https://easylist.to/',
                'repo': 'https://github.com/easylist/easylist',
                'license': 'Dual-licensed, your choice of GNU GPL v3 or later or Creative Commons Attribution-ShareAlike 3.0 or later (https://easylist.to/pages/licence.html)',
                'commit': git_head(el),
                'used_for': 'Ad and tracker host rules, element hiding rules',
            },
            {
                'name': 'EasyList Cookie List',
                'authors': 'The EasyList authors and maintainers',
                'url': 'https://easylist.to/',
                'repo': 'https://github.com/easylist/easylist',
                'license': 'Dual-licensed, your choice of GNU GPL v3 or later or Creative Commons Attribution-ShareAlike 3.0 or later (https://easylist.to/pages/licence.html)',
                'commit': git_head(el),
                'used_for': 'Cookie and consent banner hiding',
            },
            {
                'name': 'uBlock filters (uAssets)',
                'authors': 'Raymond Hill (gorhill) and the uBlock Origin contributors',
                'url': 'https://github.com/gorhill/uBlock',
                'repo': 'https://github.com/uBlockOrigin/uAssets',
                'license': 'GNU General Public License v3.0',
                'commit': git_head(ub),
                'used_for': 'Ad, tracker, badware and cookie-notice rules, plus unbreak exceptions',
            },
            {
                'name': 'ClearURLs rules',
                'authors': 'Kevin Röbert and the ClearURLs contributors',
                'url': 'https://docs.clearurls.xyz/',
                'repo': 'https://github.com/ClearURLs/Rules',
                'license': 'GNU Lesser General Public License v3.0',
                'commit': git_head(cu),
                'used_for': 'Removing tracking parameters from links and addresses',
            },
        ],
        'counts': {
            'block_all_hosts': len(block_all),
            'block_3p_hosts': len(block_3p),
            'allow_hosts': len(allow),
            'generic_hide_rules': len(g),
            'site_hide_rules': sum(len(v) for v in site.values()),
            'cookie_generic_rules': len(cg),
            'cookie_site_rules': sum(len(v) for v in csite.values()),
        },
    }
    with open(p(out, 'sources.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(sources, f, indent=2, ensure_ascii=False)
        f.write('\n')

    for k, v in sources['counts'].items():
        print('%-24s %d' % (k, v))
    print('%-24s %d' % ('typed rules skipped', STATS['typed_rules_skipped']))


if __name__ == '__main__':
    main()
