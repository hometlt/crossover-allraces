#!/usr/bin/env python3
"""Compare the existing help-menu tech trees of the All Races packages with their data.

Inputs: the graphs written by ``tools/techtree/extract.py`` and every
``UI/Layout/*.SC2Layout`` of each package. For each race the script reports

* the ``CategoryFrame_*`` frames and their ``TechTreeStructureFrame`` cards;
* reachable structures (from the race's starting units through on-card Build,
  Train and Morph commands) without a card, and cards that are not reachable
  or not structures of that race;
* cards with a production template on a building that trains nothing, and
  cards with ``TTSFT_NoProduction*`` on a building that trains units;
* buildings whose ``TechTreeProducedUnitArray`` differs from the units of their
  on-card Train commands (order kept);
* whether ``UI/Layout/DescIndex.SC2Layout`` includes the layout file.

Static only: rendering, frame sizes and engine-filled slots need Layout Preview.

Usage: python tools/techtree/layout_audit.py --graphs <dir> --out <file.json>
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def layouts(mod):
    folder = mod / 'Base.SC2Data' / 'UI' / 'Layout'
    out = {}
    if not folder.is_dir():
        return out, []
    index = folder / 'DescIndex.SC2Layout'
    included = []
    if index.exists():
        included = [i.get('path') for i in ET.parse(index).getroot().iter('Include')]
    for path in sorted(folder.glob('*.SC2Layout')):
        try:
            root = ET.parse(path).getroot()
        except ET.ParseError as error:
            out[path.name] = {'error': str(error)}
            continue
        cats = {}
        for frame in root.iter('Frame'):
            name = frame.get('name') or ''
            if name.startswith('CategoryFrame_'):
                cards = [(f.get('name'), f.get('template')) for f in frame.iter('Frame')
                         if f.get('type') == 'TechTreeStructureFrame']
                cats.setdefault(name, []).extend(cards)
        if cats:
            out[path.name] = cats
    return out, included


def reachable(race):
    units = race['units']
    starts = [s['unit'] for s in race.get('start', []) if s.get('unit')]
    seen, queue = set(starts), deque(starts)
    while queue:
        u = queue.popleft()
        for e in race['edges']:
            if e['from'] == u and e['kind'] in ('builds', 'produces', 'morphs', 'spawns') and e.get('on_card') \
                    and e['to'] in units and e['to'] not in seen:
                seen.add(e['to'])
                queue.append(e['to'])
    return seen


def audit(graph, mod):
    found, included = layouts(mod)
    result = {'layouts': {n: {c: len(v) for c, v in cats.items()} if isinstance(cats, dict) and 'error' not in cats
                          else cats for n, cats in found.items()},
              'desc_index': included, 'races': {}}
    for name in found:
        result.setdefault('not_in_desc_index', [])
        if not any(i and i.replace('\\', '/').endswith(name) for i in included):
            result['not_in_desc_index'].append(name)
    for race_id, race in graph['races'].items():
        units = race['units']
        reach = reachable(race)
        structures = {u for u, d in units.items() if d['structure']}
        trains = {}
        for c in race['commands']:
            if c['kind'] == 'produces' and c['on_card']:
                trains.setdefault(c['source'], [])
                if c['target'] not in trains[c['source']]:
                    trains[c['source']].append(c['target'])
        cards = {}
        for lay, cats in found.items():
            if not isinstance(cats, dict) or 'error' in cats:
                continue
            for cat, frames in cats.items():
                for card, template in frames:
                    if card in units or card in structures:
                        cards.setdefault(cat, []).append((card, template, lay))
        cat_for_race = max(cards, key=lambda c: len(cards[c])) if cards else None
        mine = cards.get(cat_for_race, [])
        names = {c for c, _, _ in mine}
        r = {'category': cat_for_race,
             'layout': mine[0][2] if mine else None,
             'cards': len(mine), 'structures': len(structures),
             'reachable_structures': sorted(reach & structures),
             'missing_cards': sorted((reach & structures) - names),
             'unreachable_cards': sorted(n for n in names if n not in reach),
             'production_template_without_train': sorted(c for c, t, _ in mine
                                                          if t and 'NoProduction' not in t and not trains.get(c)),
             'no_production_template_with_train': sorted(c for c, t, _ in mine
                                                         if t and 'NoProduction' in t and trains.get(c)),
             'produced_array_mismatch': {}}
        for u, d in units.items():
            if not d['structure']:
                continue
            arr = d.get('tech_tree_produced') or []
            real = trains.get(u, [])
            if arr and arr != real or (real and not arr and u in names):
                r['produced_array_mismatch'][u] = {'TechTreeProducedUnitArray': arr, 'train_commands': real}
        result['races'][race_id] = r
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--graphs', type=Path, required=True)
    p.add_argument('--out', type=Path, required=True)
    args = p.parse_args()
    out = {}
    for path in sorted(args.graphs.glob('*-techtree.json')):
        graph = json.loads(path.read_text(encoding='utf-8'))
        mod = ROOT / graph['mod']
        out[graph['mod']] = audit(graph, mod)
        for race, r in out[graph['mod']]['races'].items():
            print(f"{race:8} {str(r['category']):28} cards={r['cards']:3} reach={len(r['reachable_structures']):3} "
                  f"missing={len(r['missing_cards'])} unreachable={len(r['unreachable_cards'])} "
                  f"prodNoTrain={len(r['production_template_without_train'])} "
                  f"noProdTrain={len(r['no_production_template_with_train'])} "
                  f"arrayMismatch={len(r['produced_array_mismatch'])}")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
