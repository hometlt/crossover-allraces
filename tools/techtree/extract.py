#!/usr/bin/env python3
"""Extract the production and requirement graph of the All Races faction packages.

Ported from crossover-generals PR #1 (tools/techtree/extract.py). Reads each
package in mods/ with its local crossover-library dependencies through
tools/validate/effective.py
(parents merged, tokens expanded) and writes one JSON with, per race:

* units: every non-template unit of the race with its name keys and icon;
* commands: every Build / Train / Morph / Research command of a race unit,
  whether a command-card button reaches it, its result and its requirements;
* requirements: the Use and Show branches of each referenced requirement as an
  expression tree (AND / OR / NOT / count unit / count upgrade / compare), with
  the count state (CompleteOnly, QueuedOrBetter, ...);
* edges: "produces" (Train), "builds" (Build), "morphs" (Morph), "researches"
  (Research) and "unlocks" (a unit counted CompleteOnly in a positive Use branch
  of a command's requirement, with the AND/OR group it belongs to).

Nothing here proves runtime behaviour; Show/Use, suppression and counts on the
caster are reported as data for an Editor or SC2 check.

Usage: python tools/techtree/extract.py [--mod ...] [--out reports/techtree/generals-techtree.json]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/validate'))
from effective import Effective  # noqa: E402

PACKAGES = {
    'Dragons-Data.SC2Mod': ('Dragon',), 'Hybrids-Data.SC2Mod': ('ZHBR',),
    'Luxoria-Data.SC2Mod': ('Luxoria',), 'Synoid-Data.SC2Mod': ('Synd', 'Esch'),
    'TalDarim-Data.SC2Mod': ('PrTD',), 'UED-Data.SC2Mod': ('UED',), 'UPL-Data.SC2Mod': ('UPLL',),
    'Umojan-Data.SC2Mod': ('TerU',), 'scion-data.SC2Mod': ('Gen', 'Xayi', 'Keir'),
}
RACES = ()


class Audit:
    """effective.py with the interface of the Halo design audit (ported from crossover-halo PR #4):
    records/local/paths and resolve() = parents merged, tokens expanded."""

    def __init__(self, mod, library):
        self.eff = Effective(mod, library)
        self.mod = mod

    def load(self):
        self.eff.load()
        self.records = self.eff.records
        self.local = {k: self.eff.records[k] for k in self.eff.local}
        self.paths = self.eff.files
        self._cache = {}

    def resolve(self, key):
        if key not in self._cache:
            self._cache[key] = self.eff.expanded(key)[0] if key in self.records else None
        return self._cache[key]


def val(node, tag, default=None):
    found = node.find(tag)
    return found.get('value', default) if found is not None else default
COMMAND_KINDS = {'CAbilBuild': 'builds', 'CAbilTrain': 'produces', 'CAbilWarpTrain': 'produces', 'CAbilMorph': 'morphs',
                 'CAbilMorphPlacement': 'morphs', 'CAbilResearch': 'researches'}


class Graph:
    def __init__(self, mod, shared, races):
        self.races = races
        self.a = Audit(mod, shared)
        self.a.load()
        self.requirements = {}

    def local(self, kind):
        return [k for k, raw in self.a.local.items() if k[0] == kind and raw.get('default') != '1']

    # ------------------------------------------------------------ requirements
    def node(self, ident, depth=0):
        if not ident or depth > 12:
            return {'op': 'missing', 'id': ident}
        key = ('RequirementNode', ident)
        if key not in self.a.records:
            return {'op': 'external', 'id': ident}
        rec = self.a.resolve(key)
        tag = rec.tag
        if tag in ('CRequirementCountUnit', 'CRequirementCountUpgrade', 'CRequirementCountBehavior'):
            count = rec.find('Count')
            return {'op': {'CRequirementCountUnit': 'unit', 'CRequirementCountUpgrade': 'upgrade',
                           'CRequirementCountBehavior': 'behavior'}[tag],
                    'id': ident, 'link': count.get('Link') if count is not None else None,
                    'state': count.get('State') if count is not None else None}
        if tag == 'CRequirementConstant':
            v = rec.find('Value')
            return {'op': 'constant', 'id': ident, 'value': v.get('value') if v is not None else None}
        operands = sorted(rec.findall('OperandArray'), key=lambda n: int(n.get('index', '0')))
        op = {'CRequirementAnd': 'and', 'CRequirementOr': 'or', 'CRequirementNot': 'not',
              'CRequirementEq': 'eq', 'CRequirementLT': 'lt', 'CRequirementLTE': 'lte',
              'CRequirementGT': 'gt', 'CRequirementGTE': 'gte'}.get(tag, tag)
        return {'op': op, 'id': ident,
                'args': [self.node(o.get('value'), depth + 1) for o in operands]}

    def requirement(self, ident):
        if not ident:
            return None
        if ident not in self.requirements:
            key = ('Requirement', ident)
            if key not in self.a.records:
                self.requirements[ident] = {'external': True}
            else:
                rec = self.a.resolve(key)
                out = {}
                for n in rec.findall('NodeArray'):
                    out[n.get('index')] = self.node(n.get('Link'))
                for n in rec.findall('CanBeSuppressed'):
                    out.setdefault('can_be_suppressed', {})[n.get('index')] = n.get('value')
                self.requirements[ident] = out
        return ident

    @staticmethod
    def unlocks(expr, positive=True, group='and'):
        """Units / upgrades counted CompleteOnly under an even number of NOTs."""
        if not expr:
            return []
        op = expr.get('op')
        if op in ('unit', 'upgrade') and positive and expr.get('state', '').startswith('Complete'):
            return [{'kind': op, 'id': expr['link'], 'group': group, 'node': expr['id']}]
        if op == 'not':
            return [x for a in expr.get('args', []) for x in Graph.unlocks(a, not positive, group)]
        if op in ('and', 'or'):
            g = op if len(expr.get('args', [])) > 1 else group
            return [x for a in expr.get('args', []) for x in Graph.unlocks(a, positive, g)]
        return []

    # --------------------------------------------------------------- commands
    def card_commands(self, unit):
        out = set()
        for card in unit.findall('CardLayouts'):
            for b in card.findall('LayoutButtons'):
                if b.get('AbilCmd'):
                    out.add(b.get('AbilCmd'))
        return out

    def commands(self, uid, unit):
        on_card = self.card_commands(unit)
        out = []
        # CBehaviorSpawn on the unit (Xayid larvae): automatic, no button, counted as reachable
        for link in [n.get('Link') for n in unit.findall('BehaviorArray')]:
            key = ('Behavior', link)
            if key in self.a.records:
                beh = self.a.resolve(key)
                if beh.tag == 'CBehaviorSpawn':
                    for target in dict.fromkeys(u.get('value') for u in beh.findall('.//Unit') if u.get('value')):
                        out.append({'source': uid, 'abil': link, 'cmd': 'Behavior', 'kind': 'spawns',
                                    'target_kind': 'Unit', 'target': target, 'button': None,
                                    'on_card': True, 'behavior': True, 'requirement': None})
        for link in [n.get('Link') for n in unit.findall('AbilArray')]:
            key = ('Abil', link)
            if key not in self.a.records:
                continue
            abil = self.a.resolve(key)
            kind = COMMAND_KINDS.get(abil.tag)
            if not kind and abil.tag.startswith('CAbilEffect'):
                # Effect abilities that end in CEffectCreateUnit (UED beacon and calldowns)
                req = next((b.get('Requirements') for b in abil.findall('CmdButtonArray')
                            if b.get('index') == 'Execute'), None)
                face = next((b.get('DefaultButtonFace') for b in abil.findall('CmdButtonArray')
                             if b.get('index') == 'Execute'), None)
                for target in self.spawned(abil):
                    out.append(self.command(uid, link, 'Execute', 'spawns', 'Unit', target, req, face, on_card))
                continue
            if not kind:
                continue
            if abil.tag == 'CAbilMorphPlacement':
                target = abil.get('unit')
                req = next((b.get('Requirements') for b in abil.findall('CmdButtonArray')
                            if b.get('index') == 'Execute'), None)
                out.append(self.command(uid, link, 'Execute', kind, 'Unit', target, req, None, on_card))
                continue
            for info in abil.findall('InfoArray'):
                index = info.get('index')
                if abil.tag == 'CAbilResearch':
                    targets = [('Upgrade', val(info, 'Upgrade', info.get('Upgrade')))]
                elif abil.tag == 'CAbilMorph':
                    targets = [('Unit', val(info, 'Unit', info.get('Unit')))]
                else:
                    targets = [('Unit', u.get('value')) for u in info.findall('Unit')] or [('Unit', info.get('Unit'))]
                button = info.find('Button')
                req = button.get('Requirements') if button is not None else None
                face = button.get('DefaultButtonFace') if button is not None else None
                cmd = index if abil.tag != 'CAbilMorph' else 'Execute'
                if abil.tag == 'CAbilMorph':
                    b = next((b for b in abil.findall('CmdButtonArray') if b.get('index') == 'Execute'), None)
                    req = b.get('Requirements') if b is not None else req
                    face = b.get('DefaultButtonFace') if b is not None else face
                for tkind, target in targets:
                    if target:
                        out.append(self.command(uid, link, cmd, kind, tkind, target, req, face, on_card))
        return out

    def spawned(self, node, depth=0, seen=None):
        """Units created by CEffectCreateUnit reachable through effect links of ``node``."""
        seen = set() if seen is None else seen
        out = []
        if depth > 8:
            return out
        for el in node.iter():
            for value in list(el.attrib.values()):
                for ident in value.split(','):
                    key = ('Effect', ident.strip())
                    if key in seen or key not in self.a.records:
                        continue
                    seen.add(key)
                    eff = self.a.resolve(key)
                    if eff.tag == 'CEffectCreateUnit':
                        out += [u.get('value') for u in eff.findall('SpawnUnit') if u.get('value')]
                    out += self.spawned(eff, depth + 1, seen)
        return list(dict.fromkeys(out))

    def command(self, uid, abil, cmd, kind, tkind, target, req, face, on_card):
        return {'source': uid, 'abil': abil, 'cmd': cmd, 'kind': kind, 'target_kind': tkind,
                'target': target, 'button': face, 'on_card': f'{abil},{cmd}' in on_card,
                'requirement': self.requirement(req)}

    # ------------------------------------------------------------------ build
    def build(self):
        races = {r: {'units': {}, 'commands': [], 'edges': []} for r in self.races}
        for key in sorted(self.local('Unit')):
            unit = self.a.resolve(key)
            race = (unit.find('Race').get('value') if unit.find('Race') is not None else None)
            if race not in races:
                continue
            uid = key[1]
            attrs = {n.get('index') for n in unit.findall('Attributes') if n.get('value') == '1'}
            planes = {n.get('index') for n in unit.findall('PlaneArray') if n.get('value') == '1'}
            cats = (unit.find('EditorCategories').get('value', '') if unit.find('EditorCategories') is not None else '')
            races[race]['units'][uid] = {
                'name': val(unit, 'Name', f'Unit/Name/{uid}'),
                'structure': 'Structure' in attrs, 'air': 'Air' in planes,
                'cost': {n.get('index'): n.get('value') for n in unit.findall('CostResource')},
                'food': val(unit, 'Food'), 'editor_categories': cats,
                'tech_tree_produced': [n.get('value') for n in unit.findall('TechTreeProducedUnitArray') if n.get('value')],
                'file': self.a.paths.get(key),
            }
            races[race]['commands'].extend(self.commands(uid, unit))
        for race, data in races.items():
            rid = self.a.resolve(('Race', race))
            if rid is None:
                data['start'] = []
                continue
            data['start'] = [{'unit': n.get('Unit') or val(n, 'Unit'), 'count': n.get('Count') or val(n, 'Count', '1')}
                             for n in rid.findall('StartingUnitArray')]
            for c in data['commands']:
                data['edges'].append({'from': c['source'], 'to': c['target'], 'kind': c['kind'],
                                      'via': f"{c['abil']},{c['cmd']}", 'on_card': c['on_card'],
                                      'requirement': c['requirement']})
                req = self.requirements.get(c['requirement']) or {}
                for u in self.unlocks(req.get('Use')):
                    data['edges'].append({'from': u['id'], 'to': c['target'], 'kind': 'unlocks',
                                          'via': c['requirement'], 'group': u['group'],
                                          'requires': u['kind'], 'node': u['node'],
                                          'command': f"{c['abil']},{c['cmd']}"})
        return {'mod': str(self.a.mod), 'races': races, 'requirements': self.requirements}


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--shared', type=Path, default=ROOT.parent / 'crossover-library',
                   help='crossover-library checkout (RTSShared, RTSPower)')
    p.add_argument('--out', type=Path, default=ROOT / 'reports/allraces-sources-2026-12-23/techtree')
    args = p.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    for name, races in PACKAGES.items():
        data = Graph((ROOT / 'mods' / name).resolve(), args.shared.resolve(), races).build()
        data['mod'] = f'mods/{name}'
        out = args.out / (name.replace('.SC2Mod', '') + '-techtree.json')
        out.write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
        for race, d in data['races'].items():
            kinds = {}
            for e in d['edges']:
                kinds[e['kind']] = kinds.get(e['kind'], 0) + 1
            print(name, race, len(d['units']), 'units', kinds)
    return 0


if __name__ == '__main__':
    sys.exit(main())
