import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/refresh_publication.py"
REPORT = "dist/data/price-refresh-status.json"
ARCHIVE = "price-history/physical-national/" + "a" * 64 + ".json.gz"


class PublicationTests(unittest.TestCase):
    def run_cmd(self, folder, *args, check=True):
        # Tests must never inherit another checkout's active Git index.
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        env.update(GIT_ALLOW_PROTOCOL="file", GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
                   GIT_AUTHOR_NAME="QA", GIT_COMMITTER_NAME="QA",
                   GIT_AUTHOR_EMAIL="qa@example.invalid", GIT_COMMITTER_EMAIL="qa@example.invalid")
        result = subprocess.run(args, cwd=folder, env=env, capture_output=True)
        if check:
            self.assertEqual(result.returncode, 0, result.stderr.decode(errors="replace"))
        return result

    def git(self, folder, *args):
        return self.run_cmd(folder, "git", *args).stdout.strip()

    def commit(self, folder, path, data):
        target = folder / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        self.git(folder, "add", "--", path)
        self.git(folder, "commit", "-m", "fixture")

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=ROOT)
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.upstream = self.root / "main"
        self.worker = self.root / "runner"
        self.bundle = self.root / "recovery"
        self.git(self.root, "init", "-b", "main", "main")
        self.commit(self.upstream, "dist/styles.css", b"body {}")
        self.commit(self.upstream, REPORT, b"{}")
        self.git(self.root, "clone", "--no-local", "--depth=1", "main", "runner")
        self.base = self.git(self.worker, "rev-parse", "HEAD").decode()
        (self.worker / REPORT).write_bytes(b'{"validated":true}')
        self.git(self.worker, "add", "--", REPORT)
        self.commit(self.worker, ARCHIVE, b"\0public history")
        (self.worker / "private.tmp").write_bytes(b"untracked")

    def helper(self, action, check=True):
        return self.run_cmd(self.worker, sys.executable, SCRIPT, action, self.bundle, check=check)

    def test_recover_binary_data_on_presentation_change(self):
        self.helper("archive")
        patch = (self.bundle / "verified.patch").read_bytes()
        info = json.loads((self.bundle / "manifest.json").read_text())
        self.assertEqual(info["base"], self.base)
        self.assertEqual(info["sha256"], hashlib.sha256(patch).hexdigest())
        self.assertNotIn(b"private.tmp", patch)
        self.commit(self.upstream, "dist/styles.css", b"body {color:green}")
        self.helper("retry")
        self.assertEqual((self.worker / REPORT).read_bytes(), b'{"validated":true}')
        self.assertEqual((self.worker / ARCHIVE).read_bytes(), b"\0public history")
        self.assertEqual((self.worker / "dist/styles.css").read_bytes(), b"body {color:green}")
        self.assertEqual(self.git(self.worker, "rev-parse", "HEAD^"), self.git(self.upstream, "rev-parse", "HEAD"))
        self.assertEqual(self.git(self.worker, "diff", "--name-only", "HEAD^", "HEAD").decode().splitlines(),
                         [REPORT, ARCHIVE])

    def test_block_code_and_data_changes_without_losing_patch(self):
        self.helper("archive")
        self.assertNotEqual(self.helper("retry", check=False).returncode, 0)
        head = self.git(self.worker, "rev-parse", "HEAD")
        self.commit(self.upstream, "scripts/nightly_price_refresh.py", b"raise AssertionError()")
        self.assertNotEqual(self.helper("retry", check=False).returncode, 0)
        self.commit(self.upstream, REPORT, b'{"other":true}')
        self.assertNotEqual(self.helper("retry", check=False).returncode, 0)
        self.assertEqual(self.git(self.worker, "rev-parse", "HEAD"), head)
        self.assertTrue((self.bundle / "verified.patch").exists())

    def test_unrelated_commit_cannot_be_archived(self):
        self.commit(self.worker, "price-history/private.tmp", b"unrelated")
        self.assertNotEqual(self.helper("archive", check=False).returncode, 0)
        self.assertFalse((self.bundle / "verified.patch").exists())

    def test_corrupted_backup_blocks_retry_before_switching_branch(self):
        self.helper("archive")
        head = self.git(self.worker, "rev-parse", "HEAD")
        self.commit(self.upstream, "dist/styles.css", b"body {color:blue}")
        (self.bundle / "verified.patch").write_bytes(b"truncated")
        result = self.helper("retry", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"does not match", result.stderr)
        self.assertEqual(self.git(self.worker, "rev-parse", "HEAD"), head)

    def test_data_change_alone_requires_review(self):
        self.helper("archive")
        self.commit(self.upstream, REPORT, b'{"newer":true}')
        result = self.helper("retry", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"No safe presentation-only change", result.stderr)
        self.assertTrue((self.bundle / "verified.patch").exists())

    def test_publish_retries_once_after_validation_and_archives_failure(self):
        workflow = (ROOT / ".github/workflows/nightly-prices.yml").read_text(encoding="utf-8")
        self.assertEqual(workflow.count("git push origin HEAD:main"), 2)
        self.assertNotIn("--force", workflow)
        self.assertLess(workflow.index("refresh_publication.py archive"), workflow.index("git push origin HEAD:main"))
        retry = workflow.split("refresh_publication.py retry", 1)[1].split("git push origin HEAD:main", 1)[0]
        for command in ("python -m unittest", "npm test", "--candidate", "browser-shopping-flow.mjs",
                        "npm run build", "--dry-run"):
            self.assertIn(command, retry)
        self.assertIn("steps.publish.outcome == 'failure'", workflow)
        self.assertIn("retention-days: 7", workflow)
