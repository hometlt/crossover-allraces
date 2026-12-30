#!/usr/bin/env python3
"""Split the Synoid root catalogs into per-unit files under GameData/Synoid/.

Before: every Synoid record sat in the root catalogs of Synoid-Data.SC2Mod
(GameData/UnitData.xml, ActorData.xml, ...), and five records that Synoid uses
(PowerSupply, the Falcata fire effects, the Varangian B missile chain) sat in
GameData/Eschata/. The PvP 2 / All Races build now leaves Eschata out, so those
records move to Synoid first.

Layout written (records copied byte for byte, in their original order):

* GameData/Synoid/RaceData.xml        the Synd race;
* GameData/Synoid/Templates.xml       every record that is the parent of a record
                                      in another file, ``default="1"`` records and
                                      their local ancestors;
* GameData/Synoid/Support/<Catalog>   records shared by several units or by none;
* GameData/Synoid/Buildings/<Unit>.xml, GameData/Synoid/Units/<Unit>.xml
                                      one file per non-missile unit: the unit, every
                                      record named like it and every record only that
                                      unit reaches through its links.

The new files are registered in GameData.xml after the button files and before
Changeling.xml and Eschata, i.e. where the root catalogs load when they load
first. Parents therefore precede children under either root/manifest order.
Emptied root catalogs are deleted; GameData/GameData.xml (CGame) and Assets.txt stay.

Usage (repository root):
  python tools/organize/split_synoid.py            # plan only
  python tools/organize/split_synoid.py --write
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'validate'))
from effective import cat  # noqa: E402

MOD = ROOT / 'mods' / 'Synoid-Data.SC2Mod'
BASE = MOD / 'Base.SC2Data'
GAMEDATA = BASE / 'GameData'
OUT = 'GameData/Synoid'
KEEP_ROOT = {'GameData.xml'}                      # CGame defaults stay where they are
FROM_ESCHATA = {                                  # records Synoid uses that lived in Eschata
    'GameData/Eschata/Buildings/PowerSupply.xml': None,   # whole file
    'GameData/Eschata/Units/Falcata.xml': {'FireTankDamage', 'FireTankSet'},
    'GameData/Eschata/Units/Varangian.xml': {'VarangianBPersistent', 'VarangianBLM', 'VarangianU'},
}
TOKEN = re.compile(r'[A-Za-z0-9_@]+')
TAG = re.compile(r'<!--.*?-->|<\?.*?\?>|<!\[CDATA\[.*?\]\]>|</?[A-Za-z][^>]*?/?>', re.S)


def top_level(text):
    """(start, end, element) of every top-level element under the root, with the
    whitespace/comments before it attached to its start."""
    depth, out, start, prev_end = 0, [], None, None
    for m in TAG.finditer(text):
        tok = m.group(0)
        if tok.startswith(('<!--', '<?', '<![')):
            continue
        if tok.startswith('</'):
            depth -= 1
            if depth == 1:
                out.append([start, m.end()])
            continue
        selfclosing = tok.endswith('/>')
        if depth == 0:
            depth = 1                                   # <Catalog>
            prev_end = m.end()
            continue
        if depth == 1:
            start = m.start()
            if selfclosing:
                out.append([start, m.end()])
                continue
        if not selfclosing:
            depth += 1
    records = []
    for s, e in out:
        lead = prev_end
        body = text[s:e]
        el = ET.fromstring(body)
        records.append({'lead': text[lead:s], 'body': body, 'tag': el.tag, 'id': el.get('id'),
                        'parent': el.get('parent'), 'default': el.get('default') == '1', 'el': el})
        prev_end = e
    return records, text[prev_end:text.rindex('</Catalog>')]


def refs(el):
    out = set()
    for node in el.iter():
        for k, v in node.attrib.items():
            if k != 'id':
                out.update(TOKEN.findall(v))
    return out


def load():
    """Root catalogs (alphabetical, as effective.py loads them) and the Eschata records to move."""
    recs = []
    for path in sorted(GAMEDATA.glob('*.xml')):
        if not re.fullmatch(r'[a-z]+data\.xml', path.name.lower()) or path.name in KEEP_ROOT:
            continue
        rows, _ = top_level(path.read_text(encoding='utf-8'))
        for r in rows:
            r['src'] = str(path.relative_to(BASE))
        recs += rows
    moved = []
    for rel, ids in FROM_ESCHATA.items():
        rows, _ = top_level((BASE / rel).read_text(encoding='utf-8'))
        for r in rows:
            if ids is None or r['id'] in ids:
                r['src'] = rel
                moved.append(r)
    return recs, moved


def is_structure(unit_el, recs_by_key):
    seen, el = set(), unit_el
    while el is not None:
        for a in el.findall('Attributes'):
            if a.get('index') == 'Structure':
                return a.get('value') == '1'
        p = el.get('parent')
        if not p or ('Unit', p) in seen:
            return False
        seen.add(('Unit', p))
        el = recs_by_key.get(('Unit', p), {}).get('el')
    return False


def plan():
    recs, moved = load()
    every = recs + moved
    for i, r in enumerate(every):
        r['pos'] = i
        r['key'] = (cat(r['tag']), r['id'])
    by_key = {r['key']: r for r in every}
    by_id = defaultdict(list)
    for r in every:
        by_id[r['id']].append(r)

    def missile(r):
        if r['tag'] != 'CUnit':
            return False
        el, seen = r, set()
        while el:
            if (el['parent'] or '').upper().startswith('MISSILE'):
                return True
            cats = el['el'].find('EditorCategories')
            if cats is not None and 'Projectile' in cats.get('value', ''):
                return True
            p = el['parent']
            if not p or p in seen:
                return False
            seen.add(p)
            el = by_key.get(('Unit', p))
        return False

    owners = [r['id'] for r in every if r['tag'] == 'CUnit' and not r['default'] and not missile(r)
              and r['src'].endswith('UnitData.xml')]
    owners += [r['id'] for r in moved if r['tag'] == 'CUnit' and r['id'] not in owners]
    owner_set = set(owners)
    assign = {}
    for r in every:                                     # same ID as a unit
        if r['id'] in owner_set and not r['default']:
            assign[r['key']] = r['id']
    reach = defaultdict(set)
    for o in owners:                                    # what each unit reaches by its links
        stack = [r for r in by_id[o] if not r['default']]
        seen = set()
        while stack:
            r = stack.pop()
            if r['key'] in seen:
                continue
            seen.add(r['key'])
            reach[r['key']].add(o)
            for t in refs(r['el']):
                for x in by_id.get(t, []):
                    if x['default'] or (x['id'] in owner_set and x['id'] != o):
                        continue
                    stack.append(x)
    for r in every:
        if r['key'] in assign or r['default']:
            continue
        if len(reach.get(r['key'], ())) == 1:
            assign[r['key']] = next(iter(reach[r['key']]))
    for _ in range(3):                                  # records that point at one unit's records only
        for r in every:
            if r['key'] in assign or r['default']:
                continue
            targets = {assign.get(x['key']) for t in refs(r['el']) for x in by_id.get(t, [])
                       if x['key'] != r['key']}
            targets.discard(None)
            if len(targets) == 1 and not reach.get(r['key']):
                assign[r['key']] = targets.pop()
    files = {}
    for r in every:
        if r['tag'] == 'CRace':
            files[r['key']] = f'{OUT}/RaceData.xml'
        elif r['key'] in assign:
            o = assign[r['key']]
            kind = 'Buildings' if is_structure(by_key[('Unit', o)]['el'], by_key) else 'Units'
            files[r['key']] = f'{OUT}/{kind}/{o}.xml'
        else:
            files[r['key']] = (f"{OUT}/Support/{Path(r['src']).name}" if r['src'].count('/') == 1
                               else f"{OUT}/Support/{r['key'][0]}Data.xml")
    templates = {r['key'] for r in every if r['default']}
    changed = True
    while changed:                                      # parents used across files go to Templates
        changed = False
        for r in every:
            p = (r['key'][0], r['parent']) if r['parent'] else None
            if p in by_key and p not in templates:
                where = f'{OUT}/Templates.xml' if r['key'] in templates else files[r['key']]
                if files[p] != where:
                    templates.add(p)
                    changed = True
        for r in every:
            if r['key'] in templates:
                p = (r['key'][0], r['parent']) if r['parent'] else None
                if p in by_key and p not in templates:
                    templates.add(p)
                    changed = True
    for k in templates:
        files[k] = f'{OUT}/Templates.xml'
    return every, moved, files


def order(files):
    names = sorted(set(files.values()))
    head = [f'{OUT}/RaceData.xml', f'{OUT}/Templates.xml']
    support = [n for n in names if '/Support/' in n]
    rest = [n for n in names if n not in head and n not in support]
    return [n for n in head if n in names] + support + rest


def write(every, moved, files):
    out = defaultdict(list)
    for r in sorted(every, key=lambda r: r['pos']):
        out[files[r['key']]].append(r)
    for rel, rows in out.items():
        path = BASE / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        text = '<?xml version="1.0" encoding="utf-8"?>\n<Catalog>'
        for r in rows:
            lead = r['lead'] if r['lead'].strip() else '\n    '
            text += lead
            text += r['body']
        text += '\n</Catalog>\n'
        path.write_text(text, encoding='utf-8')
    # rewrite the sources: root catalogs lose everything, Eschata files lose the moved records
    sources = defaultdict(list)
    for r in every:
        sources[r['src']].append(r)
    for rel, rows in sources.items():
        path = BASE / rel
        text = path.read_text(encoding='utf-8')
        if rel.startswith('GameData/Eschata/') and FROM_ESCHATA[rel] is not None:
            for r in rows:
                text = text.replace(r['lead'] + r['body'], '', 1)
            path.write_text(text, encoding='utf-8')
        else:
            path.unlink()
    manifest = BASE / 'GameData.xml'
    text = manifest.read_text(encoding='utf-8')
    for rel in FROM_ESCHATA:
        if FROM_ESCHATA[rel] is None:
            text = text.replace(f'    <Catalog path="{rel}"/>\n', '')
    block = ''.join(f'    <Catalog path="{rel}"/>\n' for rel in order(files))
    anchor = '    <Catalog path="Changeling.xml"/>\n'
    assert anchor in text
    text = text.replace(anchor, block + anchor, 1)
    manifest.write_text(text, encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--write', action='store_true')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    every, moved, files = plan()
    groups = defaultdict(list)
    for r in every:
        groups[files[r['key']]].append(f'{r["key"][0]}/{r["key"][1]}')
    for rel in order(files):
        print(f'{len(groups[rel]):4} {rel}')
    print(f'{len(every)} records ({len(moved)} from Eschata) in {len(groups)} files')
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps({rel: groups[rel] for rel in order(files)}, indent=1) + '\n',
                               encoding='utf-8')
    if args.write:
        write(every, moved, files)
    return 0


if __name__ == '__main__':
    sys.exit(main())
