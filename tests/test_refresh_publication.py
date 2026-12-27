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
SHOP_STYLES = ("shopping-flow.css", "basket.css", "comparison.css", "shopper.css",
               "brands.css", "departments.css", "catalog-images.css", "product-choice.css")


class PublicationTests(unittest.TestCase):
    def run_cmd(self, folder, *args, check=True, publication_base=None):
        # Tests must never inherit another checkout's active Git index.
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        env.pop("PRICE_PUBLICATION_BASE", None)
        if publication_base is not None:
            env["PRICE_PUBLICATION_BASE"] = publication_base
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
        (self.upstream / "dist").mkdir()
        for name in (*SHOP_STYLES, "unreviewed.css", "app.js", "store-map.mjs"):
            (self.upstream / "dist" / name).write_bytes(b"/* original */")
        self.git(self.upstream, "add", "--", "dist")
        self.commit(self.upstream, "dist/styles.css", b"body {}")
        self.commit(self.upstream, REPORT, b"{}")
        self.git(self.root, "clone", "--no-local", "--depth=1", "main", "runner")
        self.base = self.git(self.worker, "rev-parse", "HEAD").decode()
        (self.worker / REPORT).write_bytes(b'{"validated":true}')
        self.git(self.worker, "add", "--", REPORT)
        self.commit(self.worker, ARCHIVE, b"\0public history")
        (self.worker / "private.tmp").write_bytes(b"untracked")

    def helper(self, action, check=True):
        return self.run_cmd(self.worker, sys.executable, SCRIPT, action, self.bundle,
                            check=check, publication_base=self.base)

    def test_daily_report_pricebooks_and_history_can_publish_together(self):
        files = ["dist/data/branch-prices.json", "dist/data/online-stores.json", "dist/data/product-identities.json",
                 "server/retailer-pricebooks.json", "server/produce-observations.json"]
        for name in files:
            path = self.worker / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('{"stores":{}}', encoding="utf-8")
        self.git(self.worker, "add", "--", *files)
        self.git(self.worker, "commit", "--amend", "--no-edit")
        self.helper("archive")
        info = json.loads((self.bundle / "manifest.json").read_bytes())
        self.assertEqual(info["base"], self.base)
        self.assertEqual(self.git(self.worker, "diff", "--name-only", info["base"], info["candidate"])
                         .decode().splitlines(), sorted([*files, REPORT, ARCHIVE]))

    def test_mixed_code_and_report_change_is_rejected_before_archiving(self):
        path = self.worker / "server/worker.mjs"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("export default {}", encoding="utf-8")
        self.git(self.worker, "add", "--", "server/worker.mjs")
        self.git(self.worker, "commit", "--amend", "--no-edit")
        result = self.helper("archive", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"Unexpected file in price commit", result.stderr)
        self.assertFalse(self.bundle.exists())

    def test_only_one_commit_after_checkout_can_be_published(self):
        self.commit(self.worker, "server/worker.mjs", b"export default {}")
        self.commit(self.worker, REPORT, b'{"validated":true,"stage":"weekly"}')
        result = self.helper("archive", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"checkout", result.stderr)
        self.assertFalse(self.bundle.exists())

    def test_unknown_checkout_fails_closed(self):
        result = self.run_cmd(self.worker, sys.executable, SCRIPT, "archive", self.bundle, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"checkout", result.stderr)
        self.assertFalse(self.bundle.exists())

    def test_price_commit_cannot_be_a_merge(self):
        head = self.git(self.worker, "rev-parse", "HEAD").decode()
        merge = self.git(self.worker, "commit-tree", "HEAD^{tree}", "-p", self.base,
                         "-p", head, "-m", "synthetic merge").decode()
        self.git(self.worker, "switch", "--detach", merge)
        result = self.helper("archive", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"one parent", result.stderr)
        self.assertFalse(self.bundle.exists())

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

    def test_recover_prices_after_storefront_style_edits(self):
        self.helper("archive")
        for name in SHOP_STYLES:
            (self.upstream / "dist" / name).write_bytes(b"body {color:green}")
        self.git(self.upstream, "commit", "-am", "change storefront styles")
        self.helper("retry")
        for name in SHOP_STYLES:
            self.assertEqual((self.worker / "dist" / name).read_bytes(), b"body {color:green}")
        self.assertEqual((self.worker / REPORT).read_bytes(), b'{"validated":true}')
        self.assertEqual((self.worker / ARCHIVE).read_bytes(), b"\0public history")
        self.assertEqual(self.git(self.worker, "diff", "--name-only", "HEAD^", "HEAD").decode().splitlines(),
                         [REPORT, ARCHIVE])

    def test_style_replay_rejects_scripts_unreviewed_styles_and_new_files(self):
        self.helper("archive")
        head = self.git(self.worker, "rev-parse", "HEAD")
        patch = (self.bundle / "verified.patch").read_bytes()
        self.commit(self.upstream, "dist/shopping-flow.css", b"body {color:green}")
        for name in ("app.js", "store-map.mjs", "unreviewed.css", "search.css"):
            with self.subTest(name=name):
                self.commit(self.upstream, "dist/" + name, b"/* changed */")
                result = self.helper("retry", check=False)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(b"No safe presentation-only change", result.stderr)
                self.assertEqual(self.git(self.worker, "rev-parse", "HEAD"), head)
                self.assertEqual((self.bundle / "verified.patch").read_bytes(), patch)
                self.git(self.upstream, "revert", "--no-edit", "HEAD")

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
        (self.worker / "price-history/private.tmp").write_bytes(b"unrelated")
        self.git(self.worker, "add", "--", "price-history/private.tmp")
        self.git(self.worker, "commit", "--amend", "--no-edit")
        result = self.helper("archive", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"Unexpected file in price commit", result.stderr)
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
        for command in ("python -m unittest", "npm test", "--candidate",
                        "npm run build", "--dry-run"):
            self.assertIn(command, retry)
        # Every verified revision, including a replay, must receive independent browser QA.
        daily, checks = workflow.split("\n  daily-storefront:\n")
        self.assertNotIn("playwright", daily)
        self.assertNotIn("browser-shopping-flow.mjs", daily)
        self.assertEqual(daily.count("revision: ${{ steps.revision.outputs.sha }}"), 2)
        self.assertLess(daily.index("--verify-published"), daily.index("id: revision"))
        self.assertIn('echo "sha=$(git rev-parse HEAD)"', daily)
        self.assertIn("needs: refresh", checks)
        self.assertIn("if: needs.refresh.outputs.revision != ''", checks)
        self.assertIn("steps: &storefront_steps", checks)
        weekly = checks.split("\n  weekly-storefront:\n")[1]
        self.assertIn("needs: weekly", weekly)
        self.assertIn("if: needs.weekly.outputs.revision != ''", weekly)
        self.assertIn("steps: *storefront_steps", weekly)
        self.assertIn("ref: ${{ needs.refresh.outputs.revision || needs.weekly.outputs.revision }}", checks)
        self.assertEqual(checks.count("contents: read"), 2)
        self.assertIn("run: node tests/browser-shopping-flow.mjs", checks)
        for unsafe in ("continue-on-error", "GH_TOKEN", "secrets.", "git push", "contents: write"):
            self.assertNotIn(unsafe, checks)
        self.assertIn("steps.publish.outcome == 'failure'", workflow)
        self.assertIn("retention-days: 7", workflow)
