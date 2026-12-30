#!/usr/bin/env python3
"""Offline effective-record dump and diff for the All Races source data packages.

Equivalence check for the producer template refactor. The script loads the
direct data dependencies named in ``DocumentInfo`` that are present as local
checkouts (crossover-library RTSShared, RTSPower) and then the faction
package in ``GameData.xml`` order plus the implicit root catalogs. It resolves
``parent`` chains with append/index array semantics, expands ``##id##`` and
named ``<?token?>`` parameters, models ``AssetArrayTemplate`` /
``TemplateParam`` substitution, and writes one canonical text per faction-package
record. Parents outside the loaded packages (Core, Liberty) stay unresolved and
are named in the output as ``external_root``, so two dumps compare only what a
faction-package or crossover-library edit can change.

Merge and array rules follow ``crossover-halo`` PR #4 and ``crossover-greygoo``
PR #1 (``tools/validate/effective.py``), ported without semantic change. They are a
model of SC2 catalog loading, not a substitute for a ModKit computed Data
export or the SC2 Editor: native class defaults and Core/Liberty templates are
not loaded.

The ``order`` check covers the one place where this model and SC2 can differ:
SC2 copies the parent when the child is declared. A parent that is declared
after its child, or declared again after it, would resolve differently in SC2
than in the merged model, so every such pair is listed.

Usage (repository root):
  python tools/validate/effective.py dump --mod mods/UED-Data.SC2Mod --out before.json
  python tools/validate/effective.py diff before.json after.json [--fields table.md]
  python tools/validate/effective.py order --mod mods/UED-Data.SC2Mod
  python tools/validate/effective.py selftest --mod mods/UED-Data.SC2Mod
"""
from __future__ import annotations

import argparse
import copy
import os
import difflib
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MOD = None  # --mod is required: mods/<Faction>-Data.SC2Mod

ARRAYS = {'CardLayouts', 'LayoutButtons', 'On', 'Offset', 'Resource', 'Attributes',
          'Collide', 'DeathArray', 'NodeArray', 'CostResource', 'Flags', 'InfoFlags',
          'ModifyFlags', 'StateFlags', 'Vitals', 'VitalArray', 'VitalMaxArray',
          'VitalRegenArray', 'InfoArray', 'CmdButtonArray', 'StartingUnitArray',
          'SoundArray', 'GroupSoundArray', 'DeathCustoms', 'Aliases',
          'CaseArray', 'StageArray', 'VeterancyLevelArray', 'LevelArray'}
# Tags written more than once without ``index`` inside one record (``BuiltOn``,
# ``PlaneArray``-style lists) are arrays in SC2; they are collected from the loaded
# catalogs before merging so that a parent link does not collapse them.
REPEATED = set()
RESERVED = {'id', 'parent', 'default'}
TOKEN = re.compile(r'##([A-Za-z0-9_]+)##')
TOKEN_ATTR = re.compile(r'(\w+)="([^"]*)"')


def cat(tag):
    if tag.startswith('CRequirement'):
        return 'Requirement' if tag == 'CRequirement' else 'RequirementNode'
    for kind in ('Actor', 'Abil', 'Effect', 'Behavior', 'Validator', 'Weapon', 'Model',
                 'Unit', 'Button', 'Upgrade', 'Race', 'Mover', 'Footprint', 'Turret',
                 'Sound', 'Alert', 'DataCollection', 'Texture', 'Accumulator'):
        if tag.startswith('C' + kind):
            return kind
    return tag[1:] if tag.startswith('C') else tag


def is_array(child, parent):
    return (child.tag in ARRAYS or child.tag in REPEATED or child.tag.endswith('Array') or 'index' in child.attrib
            or (child.tag == 'Unit' and parent.tag == 'InfoArray'))


def normalized(node):
    n = copy.deepcopy(node)
    counts = defaultdict(int)
    for child in list(n):
        if not isinstance(child.tag, str):
            continue
        if is_array(child, n):
            ix = child.get('index')
            if ix is None:
                child.set('index', str(counts[child.tag]))
            if child.get('index', '').isdigit():
                counts[child.tag] = max(counts[child.tag], int(child.get('index')) + 1)
        child[:] = list(normalized(child))
    return n


def merge(base, update):
    out = copy.deepcopy(base)
    out.tag = update.tag
    out.attrib.update(update.attrib)
    for child in update:
        if not isinstance(child.tag, str):
            continue
        matching = [x for x in out if x.tag == child.tag]
        array = is_array(child, update)
        ix = child.get('index')
        if array and ix is None:
            nc = copy.deepcopy(child)
            existing = [int(x.get('index', '-1')) for x in matching if x.get('index', '').isdigit()]
            nc.set('index', str(max(existing, default=-1) + 1))
            out.append(normalized(nc))
            continue
        target = next((x for x in matching if not array or x.get('index') == ix), None)
        if child.get('removed') == '1':
            if target is not None:
                out.remove(target)
            continue
        if target is None:
            out.append(normalized(child))
        else:
            replacement = merge(target, child)
            pos = list(out).index(target)
            out.remove(target)
            out.insert(pos, replacement)
    return out


def parse_catalog(path):
    return ET.fromstring(path.read_bytes(), parser=ET.XMLParser(target=ET.TreeBuilder(insert_pis=True)))


def token_declarations(entry):
    out = {}
    for child in entry:
        if child.tag is ET.ProcessingInstruction and (child.text or '').startswith('token'):
            attrs = dict(TOKEN_ATTR.findall(child.text))
            if 'id' in attrs:
                out[attrs['id']] = attrs.get('value')
    return out


def without_pis(node):
    for child in list(node):
        if not isinstance(child.tag, str):
            node.remove(child)
        else:
            without_pis(child)
    return node


def expand_tokens(tree, ident, values):
    values = dict(values, id=ident)

    def sub(text, depth=0):
        if depth > 8 or '##' not in text:
            return text
        return sub(TOKEN.sub(lambda m: values[m.group(1)] if values.get(m.group(1)) is not None
                             else m.group(0), text), depth + 1)

    for node in tree.iter():
        for name, value in list(node.attrib.items()):
            if name not in RESERVED:
                node.set(name, sub(value))
    return tree


def asset_templates(sound):
    """``<AssetArray TemplateParam="a,b"/>`` gets File from AssetArrayTemplate with
    ^TemplateParamN^ filled; afterwards an explicit File and a templated one with
    the same result compare equal. SC2 Editor stays the authority for the paths."""
    template = sound.find('AssetArrayTemplate')
    pattern = None
    if template is not None:
        node = template.find('File')
        pattern = node.get('value') if node is not None else template.get('File')
    for asset in sound.findall('AssetArray'):
        params = asset.get('TemplateParam')
        if params is None or pattern is None or asset.find('File') is not None or asset.get('File'):
            continue
        path = pattern
        for i, part in enumerate(params.split(','), start=1):
            path = path.replace(f'^TemplateParam{i}^', part)
        ET.SubElement(asset, 'File', {'value': path})
        del asset.attrib['TemplateParam']
    if template is not None and all(a.get('TemplateParam') is None for a in sound.findall('AssetArray')):
        sound.remove(template)


def package_dir(mod):
    return next((p for p in mod.iterdir() if p.name.lower() == 'base.sc2data'), None)


def catalog_files(mod):
    base = package_dir(mod)
    if base is None:
        raise SystemExit(f'No Base.SC2Data in {mod}')
    files = []
    manifest = base / 'GameData.xml'
    if manifest.exists():
        for entry in ET.parse(manifest).getroot().findall('Catalog'):
            path = base / entry.get('path').replace('\\', '/')
            if path.exists() and path not in files:
                files.append(path)
    gamedata = next((p for p in base.iterdir() if p.name.lower() == 'gamedata'), None)
    implicit = [path for path in (sorted(gamedata.glob('*.xml')) if gamedata else [])
                if re.fullmatch(r'[a-z]+data\.xml', path.name.lower()) and path not in files]
    # EFFECTIVE_ROOT_FIRST=1 loads the implicit root catalogs before GameData.xml's list: the
    # other possible SC2 order. A refactor that moves records between the two must pass both.
    return implicit + files if os.environ.get('EFFECTIVE_ROOT_FIRST') == '1' else files + implicit


def dependencies(mod, library):
    """Direct data dependencies from DocumentInfo that exist as local checkouts."""
    info = (mod / 'DocumentInfo').read_text(encoding='utf-8-sig')
    out, missing = [], []
    for value in re.findall(r'<Value>([^<]*)</Value>', info):
        rel = value.replace('file:', '').replace('\\', '/')
        name = rel.split('/')[-1]
        if 'crossover-library/mods/' in rel:
            path = library / 'mods' / name
            (out if (path / 'Base.SC2Data').is_dir() else missing).append(path if path.exists() else rel)
        else:
            missing.append(rel)
    return out, missing


class Effective:
    def __init__(self, mod, library):
        self.mod, self.library = mod, library
        self.records, self.local, self.files = {}, {}, {}
        self.declared, self.cache = {}, {}
        self.sequence = []          # (position, key, parent) in load order
        self.loaded, self.missing = dependencies(mod, library)

    def scan_repeated(self, packages):
        for package in packages:
            for path in catalog_files(package):
                for node in parse_catalog(path).iter():
                    tags = defaultdict(int)
                    for child in node:
                        if isinstance(child.tag, str) and 'index' not in child.attrib:
                            tags[child.tag] += 1
                    REPEATED.update(t for t, n in tags.items() if n > 1)

    def load(self):
        self.scan_repeated([p for p in self.loaded] + [self.mod])
        position = 0
        for package, islocal in [(p, False) for p in self.loaded] + [(self.mod, True)]:
            for path in catalog_files(package):
                for entry in parse_catalog(path):
                    if not isinstance(entry.tag, str) or not entry.get('id'):
                        continue
                    key = cat(entry.tag), entry.get('id')
                    clean = without_pis(copy.deepcopy(entry))
                    self.records[key] = merge(self.records[key], clean) if key in self.records else clean
                    self.declared.setdefault(key, {}).update(token_declarations(entry))
                    self.sequence.append((position, key, entry.get('parent'), islocal))
                    position += 1
                    if islocal:
                        self.local[key] = entry.tag
                        self.files[key] = str(path.relative_to(package)).replace('\\', '/')
        return self

    def chain(self, key, trail=()):
        if key in trail or key not in self.records:
            return []
        parent = self.records[key].get('parent')
        return (self.chain((key[0], parent), trail + (key,)) if parent else []) + [key]

    def resolve(self, key, trail=()):
        if key in self.cache:
            return self.cache[key]
        entry = self.records.get(key)
        if entry is None:
            return ET.Element('External', {'id': key[1]})
        parent = entry.get('parent')
        base = self.resolve((key[0], parent), trail + (key,)) if parent and key not in trail else None
        out = merge(base, entry) if base is not None and base.tag != 'External' else normalized(entry)
        self.cache[key] = out
        return out

    def token_values(self, key):
        chain = self.chain(key)
        values = {}
        for link in chain:                       # root first: defaults
            for name, default in self.declared.get(link, {}).items():
                values.setdefault(name, default)
        for link in chain:                       # passed attributes, nearest wins
            for name in list(values):
                if self.records[link].get(name) is not None:
                    values[name] = self.records[link].get(name)
        return values

    def expanded(self, key):
        values = self.token_values(key)
        tree = expand_tokens(copy.deepcopy(self.resolve(key)), key[1], values)
        for name in ('parent', 'default', *values):
            if name != 'id':
                tree.attrib.pop(name, None)
        tree.set('id', key[1])
        if tree.tag == 'CSound':
            asset_templates(tree)
        root = self.chain(key)[0] if self.chain(key) else key
        return tree, self.records[root].get('parent')

    def dump(self):
        out = {}
        for key, tag in sorted(self.local.items()):
            tree, external = self.expanded(key)
            out[f'{key[0]}/{key[1]}'] = {
                'class': tag, 'file': self.files[key],
                'template': self.records[key].get('default') == '1',
                'external_root': external, 'text': canonical(tree),
            }
        return out

    def order_problems(self):
        """Parent declared after its child, or declared again after the child."""
        first, last = {}, {}
        for pos, key, _, _ in self.sequence:
            first.setdefault(key, pos)
            last[key] = pos
        problems = []
        for pos, key, parent, islocal in self.sequence:
            if not islocal or not parent:
                continue
            pkey = (key[0], parent)
            if pkey not in first:
                continue                         # external parent (Core/Liberty)
            if first[pkey] > pos:
                problems.append(f'{key[0]}/{key[1]}: parent {parent} first declared after the child')
            elif last[pkey] > pos:
                problems.append(f'{key[0]}/{key[1]}: parent {parent} declared again after the child')
        return problems


def canonical(node, depth=0):
    attrs = ' '.join(f'{k}="{node.attrib[k]}"' for k in sorted(node.attrib))
    lines = ['  ' * depth + f'<{node.tag}{" " + attrs if attrs else ""}>']
    children = [c for c in node if isinstance(c.tag, str)]
    children.sort(key=lambda c: (c.tag, c.get('index', '').zfill(6) if c.get('index', '').isdigit() else c.get('index', '')))
    lines += [canonical(child, depth + 1) for child in children]
    return '\n'.join(lines)


def diff(before, after):
    changed = [k for k in before if k in after and
               (before[k]['text'], before[k]['external_root']) != (after[k]['text'], after[k]['external_root'])]
    removed = [k for k in before if k not in after]
    added = [k for k in after if k not in before]
    return changed, removed, added


def field_rows(text_before, text_after):
    out = []
    for line in difflib.unified_diff(text_before.splitlines(), text_after.splitlines(), lineterm='', n=0):
        if line.startswith(('---', '+++', '@@')):
            continue
        out.append(line)
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)
    for name in ('dump', 'order', 'selftest'):
        p = sub.add_parser(name)
        p.add_argument('--mod', type=Path, required=True)
        p.add_argument('--library', type=Path, default=ROOT.parent / 'crossover-library',
                       help='crossover-library checkout (default: sibling clone)')
        if name == 'dump':
            p.add_argument('--out', type=Path, required=True)
        if name == 'selftest':
            p.add_argument('--prefix', action='append', default=None,
                           help='template ID prefix to mutate (repeatable)')
    d = sub.add_parser('diff')
    d.add_argument('before', type=Path)
    d.add_argument('after', type=Path)
    d.add_argument('--fields', type=Path, help='write changed fields of every changed record as Markdown')
    args = parser.parse_args()

    if args.cmd == 'diff':
        before = json.loads(args.before.read_text(encoding='utf-8'))
        after = json.loads(args.after.read_text(encoding='utf-8'))
        changed, removed, added = diff(before, after)
        concrete = [k for k in changed if not before[k]['template']]
        templates = [k for k in changed if before[k]['template']]
        print(json.dumps({'records_before': len(before), 'records_after': len(after),
                          'changed_concrete': concrete, 'changed_templates': templates,
                          'removed': removed, 'added': added}, ensure_ascii=False, indent=1))
        if args.fields:
            lines = ['| catalog/ID | change |', '|---|---|']
            for key in changed:
                for row in field_rows(before[key]['text'], after[key]['text']):
                    lines.append(f'| `{key}` | `{row.strip()}` |')
            args.fields.write_text('\n'.join(lines) + '\n', encoding='utf-8')
        return 1 if concrete or removed else 0

    if args.cmd == 'selftest' and not args.prefix:
        parser.error('selftest needs --prefix')
    eff = Effective(args.mod.resolve(), args.library.resolve()).load()
    print(f'loaded: {[str(p) for p in eff.loaded]}; not loaded: {eff.missing}', file=sys.stderr)
    if args.cmd == 'dump':
        data = eff.dump()
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(data, indent=1, ensure_ascii=False, sort_keys=True) + '\n', encoding='utf-8')
        print(f'{len(data)} records -> {args.out}')
        return 0
    if args.cmd == 'order':
        problems = eff.order_problems()
        print(f'{len(problems)} parent-order problems')
        for line in problems:
            print('  ' + line)
        return 1 if problems else 0
    # selftest: a known edit to each producer template must reach its consumers
    templates = [k for k, tag in eff.local.items()
                 if eff.records[k].get('default') == '1' and k[1].startswith(tuple(args.prefix))]
    clean = eff.dump()
    failed = 0
    for key in sorted(templates):
        consumers = [k for k in eff.local if k != key and key in eff.chain(k)]
        if not consumers:
            continue
        mutated = Effective(eff.mod, eff.library).load()
        ET.SubElement(mutated.records[key], 'EditorDescription', {'value': 'selftest-mutation'})
        changed, _, _ = diff(clean, mutated.dump())
        hit = sorted(set(changed) & {f'{k[0]}/{k[1]}' for k in consumers})
        ok = len(hit) == len(consumers)
        failed += not ok
        print(f'{"ok  " if ok else "FAIL"} {key[0]}/{key[1]}: mutation reached {len(hit)}/{len(consumers)} consumers')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
