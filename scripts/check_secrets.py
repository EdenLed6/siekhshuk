"""Offline screening for tracked ChicShuk credentials. No credential verification or worktree reads."""
import argparse
import re
import subprocess
import sys


SENSITIVE_PATH = re.compile(
    rb'(^|/)(?:\.env(?:\.[^/]+)?|\.dev\.vars(?:\.[^/]+)?|id_rsa|id_ed25519|csb-[^/]+\.enc|'
    rb'[^/]+\.(?:p12|pfx|sqlite3?|db)(?:-wal|-shm)?)$', re.I)
CREDENTIAL = re.compile(
    rb'GOCSPX-[a-zA-Z0-9_-]{20,}|AIza[a-zA-Z0-9_-]{35}|'
    rb'gh[pousr]_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{50,}|'
    rb'cf[au]t_[a-zA-Z0-9_-]{32,}|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|'
    rb'(?i:\b(?:[A-Z0-9_]{0,30}API_TOKEN|GOOGLE_CLIENT_SECRET|CLIENT_SECRET|GITHUB_TOKEN|'
    rb'CSB_KEY|CSB_TOKEN|BASKET_BACKUP_KEY|PASSWORD)\b)["\x27]?\s*[:=]\s*'
    rb'(?!(?:process\.)?env\.)["\x27]?[A-Za-z0-9_+/.=-]{16,}')
RECENT = 20


def git(*args):
    return subprocess.check_output(['git', *args], stderr=subprocess.DEVNULL)


def scan(full):
    if full and git('rev-parse', '--is-shallow-repository').strip() == b'true':
        raise ValueError('shallow')
    commits = git('rev-list', *([] if full else [f'--max-count={RECENT}']), 'HEAD').splitlines()
    seen, issues = set(), set()
    with subprocess.Popen(['git', 'cat-file', '--batch'], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as reader:
        for sha in commits:
            rev = sha.decode('ascii')
            if CREDENTIAL.search(git('show', '-s', '--format=%B', rev)):
                issues.add(f'{rev[:12]} commit message')
            for entry in git('ls-tree', '-r', '-z', rev).split(b'\0'):
                if not entry:
                    continue
                info, path = entry.split(b'\t', 1)
                _, kind, oid = info.split()
                if kind != b'blob':
                    continue
                if CREDENTIAL.search(path):
                    issues.add(f'{rev[:12]} sensitive filename hidden')
                    continue
                name = ascii(path.decode('utf-8', 'replace'))[1:-1]
                if SENSITIVE_PATH.search(path) and not path.endswith((b'.example', b'.sample')):
                    issues.add(f'private file {name}')
                if oid in seen:
                    continue
                seen.add(oid)
                reader.stdin.write(oid + b'\n')
                reader.stdin.flush()
                actual, kind, size = reader.stdout.readline().split()
                if actual != oid or kind != b'blob':
                    raise RuntimeError('invalid Git object')
                data = reader.stdout.read(int(size))
                if len(data) != int(size) or reader.stdout.read(1) != b'\n':
                    raise RuntimeError('incomplete Git object')
                if b'\0' in data[:8192]:
                    continue
                match = CREDENTIAL.search(data)
                if match:
                    line = data.count(b'\n', 0, match.start()) + 1
                    issues.add(f'{rev[:12]} {name}:{line}')
        reader.stdin.close()
        if reader.wait() != 0:
            raise RuntimeError('Git failed')
    print(f'checked {len(commits)} snapshots, {len(seen)} distinct blobs (binary content excluded)')
    if issues:
        print('Possible exposure. Review privately and rotate affected credentials.')
        for issue in sorted(issues)[:30]:
            print('  ' + issue)
    return int(bool(issues))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--full', action='store_true', help='Check all history reachable from HEAD in a complete clone')
    try:
        sys.exit(scan(parser.parse_args().full))
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError):
        print('Scan incomplete. Check Git access and shallow history.', file=sys.stderr)
        sys.exit(2)
