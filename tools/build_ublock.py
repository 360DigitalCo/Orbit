#!/usr/bin/env python3
"""Put uBlock Origin-syntax filter lists into src/filters/ublock_bundled.txt.

Usage (run with -I so the interpreter ignores the current directory):

    python3 -I tools/build_ublock.py --easylist path/to/easylist --uassets path/to/uAssets \
        --out src/filters/ublock_bundled.txt

The lists are third-party data from the projects credited in CREDITS.md (uBlock filters by
Raymond Hill and contributors, EasyList and EasyPrivacy by the EasyList authors). They are
concatenated unmodified, apart from dropping comments and exact duplicates. Orbit's own engine
(src/ublock.rs) reads them; nothing in them is run except the small set of scriptlets Orbit
implements itself.
"""
import argparse
import glob
import os

UASSETS = ['filters.txt', 'badware.txt', 'privacy.txt', 'unbreak.txt', 'quick-fixes.txt',
           'resource-abuse.txt']
EASYLIST = ['easylist/easylist_adservers.txt', 'easylist/easylist_general_block.txt',
            'easylist/easylist_thirdparty.txt', 'easylist/easylist_allowlist.txt',
            'easylist/easylist_general_hide.txt', 'easylist/easylist_specific_hide.txt',
            'easylist/easylist_allowlist_general_hide.txt',
            'easyprivacy/easyprivacy_general.txt', 'easyprivacy/easyprivacy_trackingservers.txt',
            'easyprivacy/easyprivacy_thirdparty.txt', 'easyprivacy/easyprivacy_specific.txt',
            'easyprivacy/easyprivacy_allowlist.txt']


def read(path):
    try:
        with open(path, encoding='utf-8', errors='replace') as f:
            return f.read().splitlines()
    except OSError:
        print('missing', path)
        return []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--easylist', required=True)
    ap.add_argument('--uassets', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    files = [os.path.join(a.uassets, 'filters', n) for n in UASSETS]
    files += sorted(glob.glob(os.path.join(a.uassets, 'filters', 'filters-20*.txt')))
    files += [os.path.join(a.easylist, n) for n in EASYLIST]
    seen = set()
    out = ['! Built by tools/build_ublock.py from uBlock filters, EasyList and EasyPrivacy.']
    for f in files:
        for line in read(f):
            s = line.strip()
            if not s or s.startswith('!') or s.startswith('[') or s in seen:
                continue
            seen.add(s)
            out.append(s)
    with open(a.out, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(out) + '\n')
    print(len(out), 'rules written to', a.out)


if __name__ == '__main__':
    main()
