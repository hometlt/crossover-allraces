#!/usr/bin/env python3
"""Source-suitability audit for the All Races faction packages in ``mods/``.

For every Race ID the script checks, offline and from authored XML only:

* where the race is declared, its ``parent``, ``Selectable`` and the starting
  units (``StartingUnitArray``) after array merging;
* the producer → command → unit chain for the card's starting pair: which
  abilities produce the worker (Train/WarpTrain/Morph InfoArray or a CreateUnit
  effect), whether the producer carries that ability in ``AbilArray``, whether
  its card layout shows the command, the command button and its ``Requirements``;
* the worker's actor, weapons, the weapon effects, its sounds and its enUS/ruRU
  name keys;
* who else produces the start building (Build abilities) and which non-catalog
  files mention the Race ID (Galaxy, Triggers, lobby Attributes, tools).

It loads the package with ``effective.py`` (same merge/token model, same local
dependencies). Parents that live in Core/Liberty/Swarm/Void are external: their
fields are not modelled, so anything inherited from them is reported as
``external`` and stays open for a ModKit computed Data export.

Usage (repository root):
  python tools/validate/source_audit.py --out reports/allraces-sources-2026-12-23/suitability.json
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from effective import Effective, ROOT  # noqa: E402

# Race ID -> (package, producer, worker) from the input card (2026-12-23).
CARD = [
    ('Dragon', 'Dragons-Data.SC2Mod', 'DenizenoftheDeep', 'Plodder'),
    ('ZHBR', 'Hybrids-Data.SC2Mod', 'ZHBRTemple', 'ZHBRMinion'),
    ('Luxoria', 'Luxoria-Data.SC2Mod', 'SerpentCore', 'DesertMonkey'),
    ('LuxoriaCoop', 'Luxoria-Data.SC2Mod', 'SerpentCore', 'DesertMonkey'),
    ('Synd', 'Synoid-Data.SC2Mod', 'MycoChoir', 'Prospector'),
    ('Esch', 'Synoid-Data.SC2Mod', 'ActuationCenter', 'Catalyst'),
    ('PrTD', 'TalDarim-Data.SC2Mod', 'TalDarimCynosure', 'TalDarimLocust'),
    ('UED', 'UED-Data.SC2Mod', 'OperationHeadquarters', 'Salvager'),
    ('TerU', 'Umojan-Data.SC2Mod', 'UmojanCommandCenter', 'UmojanMCS'),
    ('UPLL', 'UPL-Data.SC2Mod', 'UPLHeadquarters', 'MiningDrone'),
    ('Gen', 'scion-data.SC2Mod', 'ProcessingCore', 'ACR'),
    ('Xayi', 'scion-data.SC2Mod', 'ScavengerNest', 'Scavenger'),
    ('Keir', 'scion-data.SC2Mod', 'Citadel', 'Converter'),
]
TEXT_EXT = {'.galaxy', '.xml', '.txt', '.mjs', '.js', '.json', '.ps1', '.py', '.SC2Layout', '.SC2Components'}
NONCAT = ('Triggers', 'Attributes')


def first(node, tag):
    """Value of a scalar field written either as attribute or child."""
    if node is None:
        return None
    if node.get(tag) is not None:
        return node.get(tag)
    child = node.find(tag)
    return child.get('value') if child is not None else None


class Package:
    def __init__(self, name, library):
        self.name = name
        self.path = ROOT / 'mods' / name
        self.eff = Effective(self.path, library).load()
        self.trees = {}

    def tree(self, catalog, ident):
        key = (catalog, ident)
        if key not in self.trees:
            self.trees[key] = self.eff.expanded(key)[0] if key in self.eff.records else None
        return self.trees[key]

    def where(self, catalog, ident):
        key = (catalog, ident)
        if key in self.eff.files:
            return self.eff.files[key]
        return 'dependency' if key in self.eff.records else None

    def external_root(self, catalog, ident):
        key = (catalog, ident)
        if key not in self.eff.records:
            return None
        chain = self.eff.chain(key)
        return self.eff.records[chain[0]].get('parent') if chain else None

    def ids(self, catalog):
        return sorted(i for (c, i) in self.eff.records if c == catalog)


def producers(pkg, unit):
    """Ability commands and effects that create ``unit``."""
    out = []
    for abil in pkg.ids('Abil'):
        tree = pkg.tree('Abil', abil)
        for info in tree.findall('InfoArray'):
            units = [info.get('Unit')] + [u.get('value') for u in info.findall('Unit')]
            if unit in units:
                button = info.find('Button')
                out.append({'kind': tree.tag, 'abil': abil, 'cmd': info.get('index'),
                            'face': first(button, 'DefaultButtonFace'),
                            'requirements': first(button, 'Requirements'),
                            'time': first(info, 'Time'),
                            'file': pkg.where('Abil', abil)})
        if tree.tag == 'CAbilMorph':
            for info in tree.findall('InfoArray'):
                if first(info, 'Unit') == unit:
                    out.append({'kind': 'CAbilMorph', 'abil': abil, 'cmd': 'Execute',
                                'file': pkg.where('Abil', abil)})
    for effect in pkg.ids('Effect'):
        tree = pkg.tree('Effect', effect)
        if tree.tag == 'CEffectCreateUnit':
            spawned = [s.get('value') for s in tree.findall('SpawnUnit')] + \
                      [s.get('Unit') for s in tree.findall('SpawnUnit')]
            if unit in spawned:
                out.append({'kind': 'CEffectCreateUnit', 'effect': effect, 'file': pkg.where('Effect', effect)})
    return out


def card_commands(tree):
    out = []
    for card in tree.findall('CardLayouts'):
        for button in card.findall('LayoutButtons'):
            cmd = first(button, 'AbilCmd')
            if cmd:
                out.append({'card': card.get('CardId') or card.get('index'), 'cmd': cmd,
                            'face': first(button, 'Face'), 'type': first(button, 'Type'),
                            'requirements': first(button, 'Requirements')})
    return out


def requirement(pkg, ident):
    if not ident:
        return None
    tree = pkg.tree('Requirement', ident)
    if tree is None:
        return {'id': ident, 'declared': False}
    nodes = {n.get('index'): n.get('Link') or first(n, 'Link') for n in tree.findall('NodeArray')}
    return {'id': ident, 'declared': True, 'file': pkg.where('Requirement', ident), 'nodes': nodes}


def actor_for(pkg, unit):
    if pkg.tree('Actor', unit) is not None:
        return unit
    for actor in pkg.ids('Actor'):
        tree = pkg.tree('Actor', actor)
        for on in tree.findall('On'):
            terms = on.get('Terms') or ''
            if re.search(rf'UnitBirth\.{re.escape(unit)}(\b|$)', terms) and on.get('Send') == 'Create':
                return actor
    return None


def weapons(pkg, unit_tree):
    out = []
    for link in unit_tree.findall('WeaponArray'):
        ident = link.get('Link') or first(link, 'Link')
        tree = pkg.tree('Weapon', ident) if ident else None
        effect = first(tree, 'Effect') if tree is not None else None
        out.append({'weapon': ident, 'declared': tree is not None,
                    'file': pkg.where('Weapon', ident) if ident else None,
                    'external_root': pkg.external_root('Weapon', ident) if ident else None,
                    'effect': effect,
                    'effect_declared': pkg.tree('Effect', effect) is not None if effect else None})
    return out


def strings(pkg, locale):
    path = pkg.path / f'{locale}.SC2Data' / 'LocalizedData' / 'GameStrings.txt'
    if not path.exists():
        return {}
    out = {}
    for line in path.read_text(encoding='utf-8-sig', errors='replace').splitlines():
        if '=' in line:
            k, v = line.split('=', 1)
            out[k] = v
    return out


def mentions(race):
    """Non-catalog files in the repository that name the Race ID."""
    pattern = re.compile(rf'(?<![A-Za-z0-9_]){re.escape(race)}(?![A-Za-z0-9_])')
    hits = []
    for path in sorted((ROOT / 'mods').rglob('*')) + sorted((ROOT / 'tools').rglob('*')):
        if not path.is_file() or path.suffix not in TEXT_EXT and path.name not in NONCAT:
            continue
        rel = str(path.relative_to(ROOT))
        if '/GameData/' in rel and path.suffix == '.xml':
            continue                              # catalogs are covered by the record checks
        if 'LocalizedData' in rel or rel.startswith('tools/validate/'):
            continue
        try:
            text = path.read_text(encoding='utf-8', errors='replace')
        except OSError:
            continue
        n = len(pattern.findall(text))
        if n:
            hits.append({'file': rel, 'count': n})
    return hits


def audit(pkg, race, producer, worker):
    race_tree = pkg.tree('Race', race)
    res = {'race': race, 'package': pkg.name}
    if race_tree is None:
        res['race_declared'] = False
        return res
    res['race_declared'] = True
    res['race_file'] = pkg.where('Race', race)
    res['race_parent'] = pkg.eff.records[('Race', race)].get('parent')
    res['race_external_root'] = pkg.external_root('Race', race)
    sel = [f.get('value') for f in race_tree.findall('Flags') if f.get('index') == 'Selectable']
    if sel:
        res['selectable'] = sel[0]
    elif res['race_parent']:
        res['selectable'] = f"inherited from {res['race_parent']}"   # Prot/Terr: Liberty, Selectable there
    else:
        res['selectable'] = 'unset (class default 0)'
    res['starting_units'] = [{'index': s.get('index'), 'unit': s.get('Unit'), 'count': s.get('Count') or '1'}
                             for s in race_tree.findall('StartingUnitArray')]
    start_ids = [s['unit'] for s in res['starting_units']]
    res['start_pair_in_race'] = {'producer': producer in start_ids, 'worker': worker in start_ids}

    ptree = pkg.tree('Unit', producer)
    wtree = pkg.tree('Unit', worker)
    res['producer'] = {'id': producer, 'declared': ptree is not None, 'file': pkg.where('Unit', producer),
                       'external_root': pkg.external_root('Unit', producer)}
    res['worker'] = {'id': worker, 'declared': wtree is not None, 'file': pkg.where('Unit', worker),
                     'external_root': pkg.external_root('Unit', worker)}
    if ptree is None or wtree is None:
        res['chain'] = 'missing unit record'
        return res
    abil_links = [a.get('Link') for a in ptree.findall('AbilArray')]
    res['producer']['abilities'] = abil_links
    cmds = card_commands(ptree)
    makers = producers(pkg, worker)
    for m in makers:
        if 'abil' in m:
            m['on_producer'] = m['abil'] in abil_links
            m['on_card'] = any(c['cmd'] == f"{m['abil']},{m['cmd']}" for c in cmds)
            m['requirement'] = requirement(pkg, m.get('requirements'))
            if m.get('face'):
                m['button_declared'] = pkg.tree('Button', m['face']) is not None
                m['button_file'] = pkg.where('Button', m['face'])
    res['worker_sources'] = makers
    direct = [m for m in makers if m.get('on_producer') and m.get('on_card')]
    res['chain'] = 'resolved' if direct else ('ability not on producer card' if makers else 'no producing command')
    res['producer_card'] = cmds
    res['producer_built_by'] = [m for m in producers(pkg, producer) if 'abil' in m]
    actor = actor_for(pkg, worker)
    res['worker']['actor'] = actor
    res['worker']['actor_file'] = pkg.where('Actor', actor) if actor else None
    res['worker']['weapons'] = weapons(pkg, wtree)
    sounds = {}
    atree = pkg.tree('Actor', actor) if actor else None
    if atree is not None:
        for tag in ('SoundArray', 'GroupSoundArray'):
            for s in atree.findall(tag):
                link = s.get('value') or first(s, 'value')
                if link:
                    sounds[f"{tag}[{s.get('index')}]"] = {'sound': link, 'declared': pkg.tree('Sound', link) is not None,
                                                         'file': pkg.where('Sound', link)}
    res['worker']['sounds'] = sounds
    en, ru = strings(pkg, 'enUS'), strings(pkg, 'ruRU')
    res['names'] = {}
    for unit in (producer, worker):
        key = f'Unit/Name/{unit}'
        res['names'][unit] = {'enUS': en.get(key), 'ruRU': ru.get(key)}
    res['race_name'] = {'enUS': en.get(f'Race/Name/{race}'), 'ruRU': ru.get(f'Race/Name/{race}')}
    res['mentions'] = mentions(race)
    return res


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--library', type=Path, default=ROOT.parent / 'crossover-library')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    packages, results = {}, []
    for race, name, producer, worker in CARD:
        if name not in packages:
            packages[name] = Package(name, args.library.resolve())
        pkg = packages[name]
        results.append(audit(pkg, race, producer, worker))
        r = results[-1]
        print(f"{race:12} {name:22} chain={r.get('chain')} selectable={r.get('selectable')} "
              f"pair={r.get('start_pair_in_race')}")
    meta = {name: {'records': len(p.eff.local), 'loaded': [str(x) for x in p.eff.loaded],
                   'not_loaded': [str(x) for x in p.eff.missing], 'order_problems': len(p.eff.order_problems())}
            for name, p in packages.items()}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({'packages': meta, 'races': results}, indent=1, ensure_ascii=False) + '\n',
                        encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
