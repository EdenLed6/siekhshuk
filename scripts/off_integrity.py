"""Run in a separate Python process with -B. Never connected to a shopper session."""
import json
import os
import stat
import sys
import tempfile
from argparse import Namespace
from pathlib import Path

import off_provider as provider
from off_audit import file_hash, run

ROOT = provider.ROOT


def protected():
    files = [p for base in ("dist/data", "server") for p in (ROOT/base).rglob("*") if p.is_file()]
    files += list((ROOT/"dist").glob("*.mjs")) + [ROOT/"dist/app.js"]
    return {p.relative_to(ROOT).as_posix(): file_hash(p) for p in files}


def check():
    before = protected()
    attempts = []
    with tempfile.TemporaryDirectory() as temporary:
        work = Path(temporary).resolve()
        if ROOT in work.parents:
            raise RuntimeError("Require private temporary storage")
        core = work/"core.json"
        rows = provider.local_snapshot()
        core.write_bytes(provider.encoded(rows))
        core.chmod(stat.S_IREAD)
        source = work/"matched.jsonl"
        source.write_bytes(b"\n".join(provider.encoded(r) for r in provider.demo()))
        frozen = file_hash(core)
        def guard(event, args):
            if event == "open" and args[2] & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND):
                candidates = args[:1]
            elif event in ("os.remove", "os.rmdir", "os.mkdir", "os.chmod", "os.truncate", "os.utime"):
                candidates = args[:1]
            elif event in ("os.rename", "os.link", "os.symlink"):
                candidates = args[:2]
            else:
                return
            # Linux rmtree emits relative leaf names anchored to directory descriptors.
            # A missing descriptor must never be interpreted as permission to skip a check.
            fd_slots = {"os.remove": (1,), "os.rmdir": (1,), "os.mkdir": (2,),
                        "os.chmod": (2,), "os.utime": (3,), "os.rename": (2, 3),
                        "os.link": (2, 3), "os.symlink": (None, 2)}
            for index, value in enumerate(candidates):
                if not isinstance(value, (str, bytes, Path)):
                    continue
                path = Path(os.fsdecode(value))
                slot = fd_slots.get(event, (None,))[index]
                fd = args[slot] if slot is not None and slot < len(args) else None
                if isinstance(fd, int) and fd >= 0 and not path.is_absolute():
                    try:
                        path = Path(os.readlink(f"/proc/self/fd/{fd}")) / path
                    except OSError as error:
                        attempts.append(event)
                        raise PermissionError("Cannot resolve directory descriptor") from error
                path = path.resolve()
                if path == core or ROOT == path or ROOT in path.parents:
                    attempts.append(event)
                    raise PermissionError("Protected input")
        sys.addaudithook(guard)
        try:
            report = run(core, source, work/"audit", "fixture", "fixture", file_hash(source))
            provider.run(Namespace(action="demo", home=work/"private"))
            if attempts or frozen != file_hash(core) or before != protected() or rows != provider.local_snapshot():
                raise RuntimeError(f"Protected inputs or decisions changed, write events {attempts}")
            print(json.dumps(dict(files=len(before), frozen=frozen, attemptedWrites=len(attempts),
                                  tree=provider.digest(before), catalog=len(rows), audit=report["quantity"])))
        finally:
            # Cleanup must run with write permission on Windows. Move the guard off this fixture only.
            fixture = core
            core = None
            fixture.chmod(stat.S_IWRITE | stat.S_IREAD)


if __name__ == "__main__":
    check()
