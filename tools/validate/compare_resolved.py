#!/usr/bin/env python3
"""Adapted from crossover-halo PR #4 tools/validate/compare_resolved.py (unchanged logic,
via crossover-greygoo PR #1).

Compare two resolved catalog exports record by record and field by field.

Input is two folders with ``Base.SC2Data/GameData/<Namespace>Data.xml``: a
Modkit resolved/computed export (``tools/validate/modkit-computed.mjs``) or the
offline one from another tool that writes the same layout. Compare like with like.

Records are keyed by namespace and ID. Each record is flattened to
``field path @attribute = value``. Order is normalized only where matching is
defined by an explicit unique index: siblings with the same tag that all carry
distinct ``index`` attributes are keyed by that index. Any other repeated field
(unindexed array entries, actor events, sound variants, command lists) is keyed
by its position, so a reordering shows up as a change.

``--entities`` compares ``<folder>/entities.json`` instead (Modkit ``data.entities``
answers written by modkit-computed.mjs): fields are JSON, a list whose items all
carry a distinct ``index`` is keyed by it, any other list by position.

``--allow`` takes a JSON list of ``{"key": "Unit/USABarracks", "fields": ["TechTreeProducedUnitArray"]}``
rows; differences in those fields are reported as intended, not as failures.

    python tools/validate/compare_resolved.py before/ after/ --out report.json --markdown report.md
Exit code 1 when an unexplained difference remains.
"""
from __future__ import annotations

import argparse
import collections
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

META = {'id', 'default', 'parent', 'externalParent'}


def flatten(node, path, out, keyed=False):
    for attr in sorted(node.attrib):
        if keyed and attr == 'index':  # already the key in ``path``
            continue
        if path.count('.') or attr not in META:
            out[f'{path}@{attr}'] = node.attrib[attr]
    text = (node.text or '').strip()
    if text:
        out[f'{path}#text'] = text
    groups = collections.defaultdict(list)
    for child in node:
        if isinstance(child.tag, str):
            groups[child.tag].append(child)
    for tag, children in groups.items():
        indices = [c.get('index') for c in children]
        keyed = None not in indices and len(set(indices)) == len(indices)
        for pos, child in enumerate(children):
            flatten(child, f'{path}.{tag}[{child.get("index") if keyed else "#" + str(pos)}]', out, keyed)


def flatten_json(value, path, out):
    if isinstance(value, dict):
        for key in sorted(value):
            flatten_json(value[key], f'{path}.{key}' if path else key, out)
    elif isinstance(value, list):
        indices = [item.get('index') if isinstance(item, dict) else None for item in value]
        keyed = None not in indices and len(set(map(str, indices))) == len(indices)
        for pos, item in enumerate(value):
            flatten_json(item, f'{path}[{indices[pos] if keyed else "#" + str(pos)}]', out)
    else:
        out[path] = value if value is None or isinstance(value, str) else json.dumps(value)


def load_entities(folder):
    path = Path(folder) / 'entities.json'
    if not path.is_file():
        sys.exit(f'{folder}: no entities.json')
    records = {}
    for entity in json.loads(path.read_text(encoding='utf-8')):
        fields = {}
        flatten_json(entity.get('fields', {}), '', fields)
        records[f'{entity["namespace"]}/{entity["entityId"]}'] = {
            'class': entity.get('class'), 'template': bool(entity.get('default')), 'external': None, 'fields': fields}
    return records


def load(folder):
    records = {}
    data = Path(folder) / 'Base.SC2Data' / 'GameData'
    files = sorted(data.glob('*.xml')) if data.is_dir() else []
    if not files:
        sys.exit(f'{folder}: no Base.SC2Data/GameData/*.xml')
    for path in files:
        namespace = path.stem[:-4] if path.stem.endswith('Data') else path.stem
        for entry in ET.parse(path).getroot():
            if not isinstance(entry.tag, str) or not entry.get('id'):
                continue
            key = f'{namespace}/{entry.get("id")}'
            fields = {}
            flatten(entry, entry.tag, fields)
            records[key] = {'class': entry.tag, 'template': entry.get('default') == '1',
                            'external': entry.get('externalParent'), 'fields': fields}
    return records


def compare(before, after, allow):
    rows, summary = [], collections.defaultdict(collections.Counter)
    for key in sorted(set(before) | set(after)):
        namespace = key.split('/', 1)[0]
        kind = 'templates' if (before.get(key) or after.get(key))['template'] else 'records'
        if key not in after:
            summary[namespace][f'removed_{kind}'] += 1
            rows.append({'key': key, 'field': '(record)', 'before': 'present', 'after': 'missing', 'verdict': 'removed'})
            continue
        if key not in before:
            summary[namespace][f'added_{kind}'] += 1
            rows.append({'key': key, 'field': '(record)', 'before': 'missing', 'after': 'present',
                         'verdict': 'added template' if kind == 'templates' else 'added'})
            continue
        summary[namespace][f'checked_{kind}'] += 1
        b, a = before[key], after[key]
        diffs = []
        if b['class'] != a['class']:
            diffs.append(('(class)', b['class'], a['class']))
        if b['external'] != a['external']:
            diffs.append(('(external parent)', b['external'], a['external']))
        for field in sorted(set(b['fields']) | set(a['fields'])):
            if b['fields'].get(field) != a['fields'].get(field):
                diffs.append((field, b['fields'].get(field), a['fields'].get(field)))
        if not diffs:
            summary[namespace][f'equal_{kind}'] += 1
            continue
        allowed = allow.get(key, ())
        verdicts = set()
        for field, old, new in diffs:
            name = (field.split('.', 2)[1] if field.count('.') and not field.startswith('(') and '@' in field
                    else field).split('[', 1)[0].split('.', 1)[0]
            verdict = ('intended' if name in allowed else
                       'template only' if kind == 'templates' else 'unexplained')
            verdicts.add(verdict)
            rows.append({'key': key, 'field': field, 'before': old, 'after': new, 'verdict': verdict})
        summary[namespace][f'changed_{kind}'] += 1
        if 'unexplained' in verdicts:
            summary[namespace]['unexplained_records'] += 1
    return rows, {ns: dict(c) for ns, c in sorted(summary.items())}


def markdown(summary, rows, limit):
    cols = ['checked_records', 'equal_records', 'changed_records', 'unexplained_records',
            'added_records', 'removed_records', 'checked_templates', 'changed_templates', 'added_templates']
    lines = ['| Каталог | ' + ' | '.join(cols) + ' |', '|---|' + '---:|' * len(cols)]
    total = collections.Counter()
    for ns, counts in summary.items():
        total.update(counts)
        lines.append(f'| {ns} | ' + ' | '.join(str(counts.get(c, 0)) for c in cols) + ' |')
    lines.append('| **всего** | ' + ' | '.join(str(total.get(c, 0)) for c in cols) + ' |')
    shown = [r for r in rows if r['verdict'] != 'template only'][:limit]
    if shown:
        lines += ['', '| каталог/ID | поле | до | после | вывод |', '|---|---|---|---|---|']
        cell = lambda v: '—' if v is None else '`' + str(v).replace('|', '\\|') + '`'  # noqa: E731
        for r in shown:
            lines.append(f"| `{r['key']}` | `{r['field']}` | {cell(r['before'])} | {cell(r['after'])} | {r['verdict']} |")
    return '\n'.join(lines) + '\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('before', type=Path)
    parser.add_argument('after', type=Path)
    parser.add_argument('--entities', action='store_true', help='compare entities.json (Modkit data.entities)')
    parser.add_argument('--allow', type=Path, help='JSON list of {key, fields} intended differences')
    parser.add_argument('--out', type=Path, help='write summary and every differing field as JSON')
    parser.add_argument('--markdown', type=Path, help='write the summary and non-template rows as a Markdown table')
    parser.add_argument('--limit', type=int, default=400, help='rows in the Markdown table')
    args = parser.parse_args()
    allow = {}
    if args.allow:
        for row in json.loads(args.allow.read_text(encoding='utf-8')):
            allow.setdefault(row['key'], set()).update(row['fields'])
    loader = load_entities if args.entities else load
    rows, summary = compare(loader(args.before), loader(args.after), allow)
    unexplained = [r for r in rows if r['verdict'] in ('unexplained', 'removed', 'added')]
    report = {'before': str(args.before), 'after': str(args.after), 'summary': summary,
              'unexplained': len(unexplained), 'rows': rows}
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(report, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    if args.markdown:
        args.markdown.parent.mkdir(parents=True, exist_ok=True)
        args.markdown.write_text(markdown(summary, rows, args.limit), encoding='utf-8')
    total = collections.Counter()
    for counts in summary.values():
        total.update(counts)
    print(json.dumps({'total': dict(total), 'unexplained_fields': len(unexplained)}, ensure_ascii=False))
    for r in unexplained[:20]:
        print(f"  {r['key']} {r['field']}: {r['before']!r} -> {r['after']!r}")
    return 1 if unexplained else 0


if __name__ == '__main__':
    sys.exit(main())
