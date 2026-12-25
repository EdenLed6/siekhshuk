from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCANNER = Path(__file__).resolve().parents[1] / 'scripts' / 'check_secrets.py'


class CheckSecrets(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.git('init', '-q')

    def git(self, *arguments):
        subprocess.run(['git', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
                        '-c', 'commit.gpgsign=false', *arguments], cwd=self.root, check=True,
                       capture_output=True)

    def commit(self, name, data, message='fixture'):
        (self.root / name).write_text(data, encoding='utf-8')
        self.git('add', '--', name)
        self.git('commit', '-qm', message)

    def scan(self, code, *args):
        result = subprocess.run([sys.executable, SCANNER, *args], cwd=self.root,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.assertEqual(result.returncode, code)
        return result.stdout

    def test_ignored_local_files_and_secret_references_are_never_reported(self):
        self.commit('.env.example', 'GOOGLE_CLIENT_SECRET=$' + '{GOOGLE_CLIENT_SECRET}')
        self.commit('workflow.yml', 'CLOUDFLARE_API_TOKEN: $' + '{{ secrets.CLOUDFLARE_API_TOKEN }}')
        self.commit('bindings.js', 'const GOOGLE_CLIENT_SECRET=process.env.GOOGLE_CLIENT_SECRET')
        (self.root / '.dev.vars').write_text('private', encoding='utf-8')
        self.assertIn(b'checked', self.scan(0))

    def test_removed_secret_and_commit_message_still_fail_without_logging_values(self):
        fake = 'GOCSPX-' + 'h' * 28
        token = 'ghp_' + 'r' * 36
        self.commit('build file.js', 'unrelated\n' + fake, message=token)
        self.commit('build file.js', 'fixed')
        output = self.scan(1)
        for value in [fake, token]:
            self.assertNotIn(value.encode(), output)
        self.assertIn(b'build file.js:2', output)
        self.assertIn(b'commit message', output)

    def test_backup_files_bindings_and_private_keys(self):
        fake = 'S' * 44
        self.commit('.dev.vars.live', '')
        self.commit('archive.sqlite', '')
        self.commit('csb-1234567890000-1234567890123456.enc', '')
        self.commit('backup.env', 'CSB_KEY=' + fake)
        self.commit('key.txt', '-----BEGIN ' + 'RSA PRIVATE KEY-----')
        self.commit('config.json', '{"CLOUDFLARE_API_TOKEN": "' + fake + '"}')
        self.commit('backup.py', 'BASKET_BACKUP_KEY=' + fake)
        output = self.scan(1)
        for name in [b'.dev.vars.live', b'archive.sqlite', b'key.txt', b'config.json', b'backup.py',
                     b'csb-1234567890000-1234567890123456.enc', b'backup.env']:
            self.assertIn(name, output)
        self.assertNotIn(fake.encode(), output)

    def test_full_mode_requires_complete_history(self):
        self.commit('hello', 'world')
        head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=self.root)
        (self.root / '.git' / 'shallow').write_bytes(head)
        self.assertIn(b'shallow', self.scan(2, '--full'))
        self.assertIn(b'checked', self.scan(0))
