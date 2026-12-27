"""Model Python's POSIX descriptor-relative rmtree events on Windows as well as Linux."""
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import off_integrity as audit


class ProbeComplete(Exception):
    pass


class WriteBoundaries(unittest.TestCase):
    def test_directory_descriptor_anchor(self):
        def exercise(hook):
            real_readlink = os.readlink
            def readlink(path, *args, **kwargs):
                if str(path) == "/proc/self/fd/32":
                    return str(audit.ROOT.parent)
                if str(path) == "/proc/self/fd/33":
                    return str(audit.ROOT)
                return real_readlink(path, *args, **kwargs)
            with patch.object(os, "readlink", readlink):
                for event in ("os.remove", "os.rmdir"):
                    hook(event, ("queue.json", 32))
                    with self.assertRaises(PermissionError):
                        hook(event, ("queue.json", 33))
                    with self.assertRaises(PermissionError):
                        hook(event, (str(audit.ROOT / "file.json"), 32))
                with self.assertRaises(PermissionError):
                    hook("os.rename", ("a", "b", 32, 33))
                with self.assertRaises(PermissionError):
                    hook("open", (str(audit.ROOT / "file.json"), "w", os.O_WRONLY))
                raise ProbeComplete()
        with patch.object(audit, "protected", return_value={}), patch.object(
                audit.provider, "local_snapshot", return_value=[]), patch.object(
                    sys, "addaudithook", exercise), self.assertRaises(ProbeComplete):
            audit.check()
