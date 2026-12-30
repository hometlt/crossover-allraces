#!/usr/bin/env python3
"""Move fields that every unit of a faction repeats into one faction unit template.

For each source package in ``mods/`` the script picks the members of a group:

* ``CUnit`` records declared once in the package, without ``parent`` and without
  ``default``, whose ``Unit/Name/<id>`` key exists in the package's enUS
  GameStrings (a stock override such as ``Thor`` or ``Archon`` has no own name and
  is skipped, because giving it a parent could change the stock record);
* in the same catalog file and with the same ``Race`` value. ``Race=Esch`` is
  skipped: ``tools/build-dist.mjs`` (PvP 2 profile) rewrites the authored ``Race``
  field of those units by text.

A field moves only when every member of the group writes it identically on one
line and it is a scalar or an array entry with an explicit ``index`` (unindexed
array entries would be renumbered by inheritance). A group needs at least
three members and two common fields. The template ``AR<Package>Data<Race>Unit``
(``default="1"``, no parent, like the members) is written immediately before the
first member in the same file, so it is declared before every child in any load
order; members get ``parent`` and lose the moved lines. Nothing else changes.

Usage (repository root):
  python tools/organize/unit_templates.py            # report only
  python tools/organize/unit_templates.py --write    # edit the packages
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'validate'))
from effective import catalog_files, is_array  # noqa: E402

PACKAGES = {
    'Dragons-Data.SC2Mod': 'Dragons', 'Hybrids-Data.SC2Mod': 'Hybrids',
    'Luxoria-Data.SC2Mod': 'Luxoria', 'Synoid-Data.SC2Mod': 'Synoid',
    'TalDarim-Data.SC2Mod': 'TalDarim', 'UED-Data.SC2Mod': 'UED',
    'UPL-Data.SC2Mod': 'UPL', 'Umojan-Data.SC2Mod': 'Umojan', 'scion-data.SC2Mod': 'Scion',
}
SKIP_RACES = {'Esch'}
MIN_MEMBERS, MIN_FIELDS = 3, 2


def canon(el):
    return el.tag + ''.join(f' {k}="{v}"' for k, v in sorted(el.attrib.items()))


def unit_names(mod):
    path = mod / 'enUS.SC2Data' / 'LocalizedData' / 'GameStrings.txt'
    names = set()
    for line in path.read_text(encoding='utf-8-sig', errors='replace').splitlines():
        if line.startswith('Unit/Name/') and '=' in line:
            names.add(line.split('=', 1)[0][len('Unit/Name/'):])
    return names


def single_line_fields(text):
    """Map canon(field) -> line for one-line self-closing child elements of a record text."""
    out = {}
    for line in text.splitlines()[1:-1]:
        s = line.strip()
        if not (s.startswith('<') and s.endswith('/>')) or s.startswith('<!--'):
            continue
        try:
            el = ET.fromstring(s)
        except ET.ParseError:
            continue
        out.setdefault(canon(el), []).append(line)
    return out


def record_span(text, tag, ident):
    m = re.search(rf'^([ \t]*)<{tag}\b[^>]*?\sid="{re.escape(ident)}"[^>]*?>', text, re.M)
    if not m:
        raise SystemExit(f'{tag} {ident}: opening tag not found')
    if m.group(0).endswith('/>'):
        return m.start(), m.end(), m.group(1)
    end = text.index(f'</{tag}>', m.end()) + len(f'</{tag}>')
    return m.start(), end, m.group(1)


def plan(mod, short):
    names = unit_names(mod)
    declared = Counter()
    files = catalog_files(mod)
    for f in files:
        for e in ET.parse(f).getroot():
            if isinstance(e.tag, str) and e.get('id'):
                declared[(e.tag, e.get('id'))] += 1
    groups = []
    for f in files:
        members = defaultdict(list)
        for e in ET.parse(f).getroot():
            if (e.tag != 'CUnit' or not e.get('id') or e.get('parent') or e.get('default')
                    or e.get('id') not in names or declared[('CUnit', e.get('id'))] != 1):
                continue
            race = e.find('Race')
            if race is None or race.get('value') in SKIP_RACES:
                continue
            members[(race.get('value'), e.get('parent'))].append(e)
        text = f.read_text(encoding='utf-8')
        for (race, parent), elems in members.items():
            if len(elems) < MIN_MEMBERS:
                continue
            counts, ordered = Counter(), []
            for e in elems:
                keys = Counter((c.tag, c.get('index')) for c in e if isinstance(c.tag, str))
                for c in e:
                    if not isinstance(c.tag, str) or len(c) or keys[(c.tag, c.get('index'))] != 1:
                        continue
                    if is_array(c, e) and c.get('index') is None:
                        continue
                    counts[canon(c)] += 1
                    if e is elems[0]:
                        ordered.append(canon(c))
            common = [k for k in ordered if counts[k] == len(elems)]
            # every common field must be written on exactly one line in every member
            for e in elems:
                start, end, _ = record_span(text, 'CUnit', e.get('id'))
                lines = single_line_fields(text[start:end])
                common = [k for k in common if len(lines.get(k, [])) == 1]
            if len(common) < MIN_FIELDS:
                continue
            template = f'AR{short}Data{race}Unit'
            if any(i == template for (_, i) in declared):
                raise SystemExit(f'{template} already declared')
            groups.append({'file': str(f.relative_to(ROOT)), 'race': race, 'parent': parent, 'template': template,
                           'members': [e.get('id') for e in elems], 'fields': common})
    return groups


def common_fields(text, elems):
    """Single-line scalar/keyed fields written identically by every element, in the first one's order."""
    counts, ordered = Counter(), []
    for e in elems:
        keys = Counter((c.tag, c.get('index')) for c in e if isinstance(c.tag, str))
        for c in e:
            if not isinstance(c.tag, str) or len(c) or keys[(c.tag, c.get('index'))] != 1:
                continue
            if is_array(c, e) and c.get('index') is None:
                continue
            counts[canon(c)] += 1
            if e is elems[0]:
                ordered.append(canon(c))
    common = [k for k in ordered if counts[k] == len(elems)]
    for e in elems:
        start, end, _ = record_span(text[e.get('__file')], 'CUnit', e.get('id'))
        lines = single_line_fields(text[e.get('__file')][start:end])
        common = [k for k in common if len(lines.get(k, [])) == 1]
    return common


def plan_existing(mod, short):
    """Fields every direct child of an existing local CUnit template repeats."""
    files = catalog_files(mod)
    text = {str(f): f.read_text(encoding='utf-8') for f in files}
    declared, children, templates = Counter(), defaultdict(list), {}
    for f in files:
        for e in ET.parse(f).getroot():
            if not isinstance(e.tag, str) or not e.get('id'):
                continue
            e.set('__file', str(f))
            declared[(e.tag, e.get('id'))] += 1
            if e.tag == 'CUnit' and e.get('default') == '1':
                templates[e.get('id')] = e
            if e.tag == 'CUnit' and e.get('parent'):
                children[e.get('parent')].append(e)
    groups = []
    for tid, t in templates.items():
        kids = children.get(tid, [])
        if declared[('CUnit', tid)] != 1 or len(kids) < MIN_MEMBERS:
            continue
        if any(declared[('CUnit', k.get('id'))] != 1 for k in kids):
            continue
        common = common_fields(text, kids)
        start, end, _ = record_span(text[t.get('__file')], 'CUnit', tid)
        tlines = single_line_fields(text[t.get('__file')][start:end])
        tkeys = Counter()
        for c in t:
            if isinstance(c.tag, str):
                tkeys[(c.tag, c.get('index'))] += 1
        keep = []
        for k in common:
            el = ET.fromstring(f'<{k}/>')
            n = tkeys[(el.tag, el.get('index'))]
            if n == 0:                       # never overwrite a value the template already sets
                keep.append(k)
        if len(keep) < 1:
            continue
        groups.append({'file': str(Path(t.get('__file')).relative_to(ROOT)), 'template': tid, 'existing': True,
                       'members': [k.get('id') for k in kids],
                       'member_files': sorted({str(Path(k.get('__file')).relative_to(ROOT)) for k in kids}),
                       'fields': keep})
    return groups


def apply_existing(group):
    texts = {}
    for rel in set(group['member_files']) | {group['file']}:
        texts[rel] = (ROOT / rel).read_text(encoding='utf-8')
    moved = {}
    for rel in group['member_files']:
        text = texts[rel]
        for ident in group['members']:
            try:
                start, end, _ = record_span(text, 'CUnit', ident)
            except SystemExit:
                continue
            body = text[start:end]
            lines = single_line_fields(body)
            for key in group['fields']:
                line = lines[key][0]
                moved.setdefault(key, line)
                body = body.replace(line + '\n', '', 1) if line + '\n' in body else body.replace(line, '', 1)
            text = text[:start] + body + text[end:]
        texts[rel] = text
    text = texts[group['file']]
    start, end, indent = record_span(text, 'CUnit', group['template'])
    body = text[start:end]
    tlines = single_line_fields(body)
    nl = '\r\n' if '\r\n' in body else '\n'
    for key in group['fields']:
        el = ET.fromstring(f'<{key}/>')
        old = [ls for k, ls in tlines.items()
               if ET.fromstring(f'<{k}/>').tag == el.tag and ET.fromstring(f'<{k}/>').get('index') == el.get('index')]
        new_line = moved[key]
        if body.rstrip().endswith('/>') and body.count('<') == 1:
            body = body[:-2].rstrip() + '>' + nl + new_line + nl + indent + '</CUnit>'
        elif old:
            body = body.replace(old[0][0], new_line.replace(new_line.strip(), new_line.strip()), 1)
        else:
            close = body.rindex('</CUnit>')
            line_start = body.rfind('\n', 0, close) + 1
            body = body[:line_start] + new_line.rstrip('\r') + nl + body[line_start:]
    texts[group['file']] = text[:start] + body + text[end:]
    for rel, text in texts.items():
        (ROOT / rel).write_text(text, encoding='utf-8')


def apply(group):
    path = ROOT / group['file']
    text = path.read_text(encoding='utf-8')
    members = group['members']
    first_start, _, indent = record_span(text, 'CUnit', members[0])
    child_indent = None
    # edit members from the end so earlier offsets stay valid
    spans = sorted(((record_span(text, 'CUnit', m), m) for m in members), key=lambda x: -x[0][0])
    template_lines = {}
    for (start, end, _), ident in spans:
        body = text[start:end]
        lines = single_line_fields(body)
        for key in group['fields']:
            line = lines[key][0]
            template_lines.setdefault(key, line.strip())
            if child_indent is None:
                child_indent = line[:len(line) - len(line.lstrip())]
            body = body.replace(line + '\n', '', 1) if line + '\n' in body else body.replace(line, '', 1)
        opening = re.match(r'<CUnit\b[^>]*', body.lstrip()).group(0)
        if group.get('parent'):
            new = re.sub(r'\sparent="[^"]*"', f' parent="{group["template"]}"', opening, count=1)
        else:
            new = opening.replace(f'id="{ident}"', f'id="{ident}" parent="{group["template"]}"', 1)
        body = body.replace(opening, new, 1)
        text = text[:start] + body + text[end:]
    nl = '\r\n' if '\r\n' in text else '\n'
    parent = f' parent="{group["parent"]}"' if group.get('parent') else ''
    block = [f'{indent}<CUnit default="1" id="{group["template"]}"{parent}>']
    block += [f'{child_indent or indent + "    "}{template_lines[k]}' for k in group['fields']]
    block += [f'{indent}</CUnit>']
    first_start, _, _ = record_span(text, 'CUnit', members[0])
    text = text[:first_start] + nl.join(block) + nl + text[first_start:]
    path.write_text(text, encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--write', action='store_true')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    all_groups = []
    for name, short in PACKAGES.items():
        groups = plan(ROOT / 'mods' / name, short) + plan_existing(ROOT / 'mods' / name, short)
        for g in groups:
            g['package'] = name
            print(f"{name:22} {g.get('race', '-'):9} {g['template']:32} members={len(g['members']):3} "
                  f"fields={len(g['fields'])} {g['fields']}")
        all_groups += groups
    if args.write:
        for g in all_groups:
            apply_existing(g) if g.get('existing') else apply(g)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(all_groups, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
