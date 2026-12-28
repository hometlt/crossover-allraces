"""Package a built ModKit workspace for PvP 2 without installing npm packages on the runner."""

import argparse
import hashlib
import io
import json
import os
import subprocess
import tarfile
from pathlib import Path, PurePosixPath


CORE = 'modkit-core/apps/mcp'
BLIZZARD = 'modkit-extensions-blizzard'
ESBUILD = '@esbuild/linux-x64'
GENERATED_GALAXY = Path(BLIZZARD) / 'starcraft2/modules/galaxy/language/native-api.generated.js'
# The ViseAI generator wraps the stock melee scripts of these races.
STOCK_AI = [Path('references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs') / race / f'{race}.galaxy'
            for race in ('Terran', 'Zerg', 'Protoss')]
EXCLUDED_DIRS = {'node_modules', '.git', '.tmp', '.temp', 'MKTEMP', '.cache', 'target',
                 'test', 'tests', 'test-e2e', 'coverage', '__pycache__', 'vendor'}
EXCLUDED_SUFFIXES = {'.tsbuildinfo', '.pyc', '.log', '.map', '.key', '.pem', '.pfx',
                     '.sc2map', '.sc2mod', '.sc2replay'}


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args]).decode('utf-8')


def included(path):
    return (not EXCLUDED_DIRS.intersection(path.parts) and
            path.suffix.lower() not in EXCLUDED_SUFFIXES and
            not path.name.startswith('.env') and
            path.name not in {'.npmrc', '.mcp.json', 'provider.json', 'credentials.dpapi.json'})


def lookup(package, name):
    for directory in (package, *package.parents):
        candidate = directory / 'node_modules' / name
        if (candidate / 'package.json').is_file():
            return candidate.resolve()
    return None


def dependency_graph(workspace):
    pending = [workspace / CORE, workspace / BLIZZARD / 'starcraft2']
    esbuild = lookup(workspace / BLIZZARD, 'esbuild')
    if esbuild is None:
        raise FileNotFoundError('Install the workspace dependencies on the packaging machine first')
    pending.append(esbuild)
    links = {workspace / BLIZZARD / 'node_modules/esbuild': esbuild}
    optional_peer_links = {}
    packages = {}
    while pending:
        package = pending.pop()
        if package in packages:
            continue
        package.relative_to(workspace)
        manifest = json.loads((package / 'package.json').read_text(encoding='utf-8'))
        packages[package] = manifest
        required = set(manifest.get('dependencies', {}))
        optional = set(manifest.get('optionalDependencies', {}))
        for name in manifest.get('peerDependencies', {}):
            if manifest.get('peerDependenciesMeta', {}).get(name, {}).get('optional'):
                target = lookup(package, name)
                if target is not None:
                    optional_peer_links[package / 'node_modules' / name] = target
            else:
                required.add(name)
        if package == workspace / CORE:
            required.add('@modelcontextprotocol/client')
        for name in sorted(required | optional):
            if name.startswith('@esbuild/'):
                continue
            target = lookup(package, name)
            if target is None:
                if name in optional:
                    continue
                raise FileNotFoundError(f'{manifest["name"]}: missing {name}')
            if target != package / 'node_modules' / name:
                links[package / 'node_modules' / name] = target
            pending.append(target)
    links.update({link: target for link, target in optional_peer_links.items()
                  if target in packages and link != target})
    return packages, links, esbuild


def add_file(archive, source, destination, seen):
    if destination in seen or not source.is_file() or source.is_symlink():
        return
    archive.add(source, destination.as_posix(), recursive=False)
    seen.add(destination)


def add_tree(archive, source, destination, seen):
    for current, dirs, files in os.walk(source):
        current = Path(current)
        dirs[:] = sorted(name for name in dirs if included(Path(name)) and
                         not (current / name).is_symlink() and not (current / name).is_junction())
        for name in sorted(files):
            file = current / name
            rel = file.relative_to(source)
            if included(rel):
                add_file(archive, file, destination / rel, seen)


def add_data(archive, path, data, mode=0o644):
    item = tarfile.TarInfo(path.as_posix())
    item.size = len(data)
    item.mode = mode
    archive.addfile(item, io.BytesIO(data))


def package_runtime(workspace, binary_package, output):
    if not (workspace / GENERATED_GALAXY).is_file():
        raise FileNotFoundError('Build the Blizzard extension to generate the Galaxy native API before packaging')
    missing = [str(path) for path in STOCK_AI if not (workspace / path).is_file()]
    if missing:
        raise FileNotFoundError('Missing stock melee scripts: ' + ', '.join(missing))
    packages, links, esbuild = dependency_graph(workspace)
    esbuild_version = packages[esbuild]['version']
    with tarfile.open(binary_package, 'r:gz') as native:
        native_manifest = native.extractfile('package/package.json').read()
        manifest = json.loads(native_manifest)
        if (manifest['name'], manifest['version']) != (ESBUILD, esbuild_version):
            raise ValueError(f'Expected {ESBUILD}@{esbuild_version}')
        native_binary = native.extractfile('package/bin/esbuild').read()
        if not native_binary.startswith(b'\x7fELF'):
            raise ValueError('Expected an ELF esbuild binary')

    tracked, revisions, seen = {}, {}, set()
    with tarfile.open(output, 'x:gz', compresslevel=4) as archive:
        for package in sorted(packages):
            rel = package.relative_to(workspace)
            if rel.parts[0] == 'node_modules':
                add_tree(archive, package, rel, seen)
                continue
            repository = workspace / rel.parts[0]
            if repository not in tracked:
                tracked[repository] = [Path(name) for name in git(repository, 'ls-files', '-z').split('\0') if name]
                revisions[repository.name] = {'head': git(repository, 'rev-parse', 'HEAD').strip(),
                                              'dirty': bool(git(repository, 'status', '--porcelain', '-uno'))}
            for file in tracked[repository]:
                if file.is_relative_to(package.relative_to(repository)) and included(file):
                    add_file(archive, repository / file, Path(repository.name) / file, seen)
            add_tree(archive, package / 'dist', rel / 'dist', seen)
        add_file(archive, workspace / BLIZZARD / 'package.json', Path(BLIZZARD) / 'package.json', seen)
        add_file(archive, workspace / GENERATED_GALAXY, GENERATED_GALAXY, seen)
        for path in STOCK_AI:
            add_file(archive, workspace / path, path, seen)
        runtime = Path(BLIZZARD) / 'starcraft2/modules/game/battlenet/native-runtime'
        add_file(archive, workspace / runtime / 'content_login_headless.py', runtime / 'content_login_headless.py', seen)
        platform = esbuild.relative_to(workspace) / 'node_modules' / ESBUILD
        add_data(archive, platform / 'package.json', native_manifest)
        add_data(archive, platform / 'bin/esbuild', native_binary, mode=0o755)
        for link, target in sorted(links.items()):
            path = PurePosixPath(link.relative_to(workspace).as_posix())
            item = tarfile.TarInfo(path.as_posix())
            item.type = tarfile.SYMTYPE
            item.linkname = Path(os.path.relpath(target, link.parent)).as_posix()
            archive.addfile(item)
        record = {'schemaVersion': 1, 'platform': 'linux-x64', 'workspace': revisions,
                  'esbuild': esbuild_version, 'packages': len(packages)}
        add_data(archive, Path('pvp2-modkit-runtime.json'), (json.dumps(record, indent=2) + '\n').encode())

    with output.open('rb') as file:
        digest = hashlib.file_digest(file, 'sha256').hexdigest()
    output.with_name(output.name + '.sha256').write_text(f'{digest}  {output.name}\n', encoding='utf-8')
    print(f'{output} ({output.stat().st_size} bytes) SHA-256 {digest}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('workspace', type=Path)
    parser.add_argument('esbuild_linux_x64_tgz', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    package_runtime(args.workspace.resolve(), args.esbuild_linux_x64_tgz, args.output)
