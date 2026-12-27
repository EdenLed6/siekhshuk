"""Synthetic weekly checks. All network and real snapshot adapters are replaced."""
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import off_weekly as job
from off_provider import save, state, release

HEAD = "d" * 40


class WeeklyTests(unittest.TestCase):
    def test_attestation_rejects_different_or_unsuccessful_ci(self):
        ref = {"object": {"sha": HEAD}}
        ok = dict(head_sha=HEAD, head_branch="main", event="push", path=".github/workflows/ci.yml",
                  status="completed", conclusion="success")
        with patch.object(job, "clean_checkout", return_value=HEAD):
            for change in ({}, {"head_sha": "0"*40}, {"status": "queued"}, {"conclusion": "failure"},
                           {"event": "pull_request"}, {"path": "wrong"}, {"head_branch": "preview"}):
                with self.subTest(change=change), patch.object(job, "github", side_effect=[
                        ref, {"workflow_runs": [{**ok, **change}]}]):
                    if change:
                        with self.assertRaises(ValueError):
                            job.validated_head()
                    else:
                        self.assertEqual(job.validated_head(), HEAD)
            with patch.object(job, "github", return_value={"object": {"sha": "0"*40}}):
                with self.assertRaises(ValueError):
                    job.validated_head()
        with patch.object(job.subprocess, "check_output", side_effect=[HEAD.encode(), b"?? untracked"]):
            with self.assertRaises(ValueError):
                job.clean_checkout()

    def test_public_runner_and_missing_consent_block_before_network(self):
        with patch.object(job, "validated_head") as head, patch.dict(os.environ, GITHUB_ACTIONS="true"):
            with self.assertRaises(ValueError):
                job.main(["--authorized-download", "--home", "private"])
            with patch("sys.stderr", io.StringIO()), self.assertRaises(SystemExit):
                job.main(["--home", "private"])
            head.assert_not_called()
        workflow = (job.ROOT / ".github/workflows/off-provider.yml").read_text(encoding="utf-8-sig")
        for forbidden in ("secrets.", "upload-artifact", "authorized-download", "write", "--home", "self-hosted"):
            self.assertNotIn(forbidden, workflow)
        self.assertIn("persist-credentials: false", workflow)

    def test_foreign_lock_survives_failed_acquisition(self):
        with tempfile.TemporaryDirectory() as d:
            home = Path(d) / "provider"
            with job.exclusive(home):
                with self.assertRaises(FileExistsError), job.exclusive(home):
                    self.fail("Concurrent writer allowed")
                self.assertTrue((Path(d) / "provider.off-lock").exists())

    def test_disabled_audit_and_revalidation_before_switch(self):
        with tempfile.TemporaryDirectory() as d:
            home = Path(d).resolve() / "provider"
            policy = state(home)
            policy["enabled"]["brands"] = True
            save(home / "policy.json", policy)
            save(home / "active.json", "previous")
            def fake_world(core, out, commit, audit):
                self.assertFalse(audit)
                out.mkdir(exist_ok=True)
                rows = out / "matches.jsonl"
                rows.write_bytes(b"{}\n")
                return {"quantity_audit": audit, "source": {"commit": commit, "core_sha256": job.file_hash(core),
                        "matches.jsonl": job.file_hash(rows), "date": "2026-01-01T00:00:00Z"}}
            def fake_sync(args, **opts):
                self.assertIn("--private-review", args)
                self.assertIn("--checksum", args)
                stage = Path(args[args.index("--home")+1])
                self.assertNotEqual(home, stage)
                save(stage / "source.json", [])
                save(stage / "queue.json", [])
                release([], policy, False, stage, 2000000000, {})
            with patch.object(job, "world", side_effect=fake_world), patch.object(job, "snapshot", return_value=b"[]"), \
                    patch.object(job.subprocess, "run", side_effect=fake_sync), \
                    patch.object(job, "validated_head", side_effect=["wrong", HEAD]):
                with self.assertRaises(ValueError):
                    job.review(home, HEAD)
                self.assertEqual(job.load(home / "active.json"), "previous")
                version = job.review(home, HEAD)
                self.assertEqual(job.load(home / "active.json")["manifest"]["version"], version)
                self.assertEqual(state(home), policy)
            with patch.object(job, "world", side_effect=TimeoutError), patch.object(job, "snapshot", return_value=b"[]"):
                with self.assertRaises(TimeoutError):
                    job.review(home, HEAD)
                self.assertEqual(job.load(home / "active.json")["manifest"]["version"], version)

    def test_failure_to_replace_pointer_restores_working_inputs(self):
        with tempfile.TemporaryDirectory() as d:
            stage = Path(d) / "staged"
            home = Path(d) / "review"
            policy = state(home)
            for k in ("policy", "source", "queue", "active"):
                save(home / (k+".json"), "old")
                save(stage / (k+".json"), policy if k == "policy" else "new")
            release([], policy, False, stage, 2000000000, {})
            replace = os.replace
            def fail(source, dest):
                if dest.name == "active.json":
                    raise OSError("pointer locked")
                replace(source, dest)
            with patch.object(os, "replace", side_effect=fail), self.assertRaises(OSError):
                job.activate(stage, home)
            for k in ("policy", "source", "queue", "active"):
                self.assertEqual(job.load(home / (k+".json")), "old")
