import re
import sys
import unittest
from pathlib import Path
from html.parser import HTMLParser

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from markdown_html import render_markdown, cells, table_at


class Tags(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.tags = []
        self.links = []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag)
        if tag == 'a':
            self.links.append(dict(attrs).get('href'))


class MarkdownTests(unittest.TestCase):
    def test_hebrew_and_inline(self):
        html = render_markdown('# כותרת\n\n**מחיר** ו-*סל*, \x60a < b\x60, [קישור](/project/)\n')
        self.assertIn('<h1>כותרת</h1>', html)
        self.assertIn('<strong>מחיר</strong>', html)
        self.assertIn('<em>סל</em>', html)
        self.assertIn('<code>a &lt; b</code>', html)
        self.assertIn('href="/project/"', html)

    def test_table(self):
        html = render_markdown('| כותרת | קוד |\n| --- | --- |\n| a \\| b | \x60x|y\x60 |\n')
        self.assertEqual(Tags(html).tags.count('th'), 2)
        self.assertEqual(Tags(html).tags.count('td'), 2)
        self.assertIn('a | b', html)
        self.assertIn('<code>x|y</code>', html)

    def test_lists_code_quote(self):
        html = render_markdown('3. first\n4. second\n\n- item\n\n\x60\x60\x60sh\nx < y && z\n\x60\x60\x60\n\n> quote')
        self.assertIn('<ol start="3">', html)
        self.assertEqual(Tags(html).tags.count('li'), 3)
        self.assertIn('<pre><code class="language-sh">x &lt; y &amp;&amp; z\n</code></pre>', html)
        self.assertIn('<blockquote>', html)

    def test_safe_html(self):
        html = render_markdown('<script>alert(1)</script>\n\n[x](javascript:alert(1)) [y](//bad.example) [ok](https://example.com/?a=1&b=2)')
        self.assertNotIn('<script>', html)
        self.assertEqual(Tags(html).links, ['https://example.com/?a=1&b=2'])

    def test_all_existing_project_documents(self):
        names = 'release regional-qa kiosks price-ranges product architecture coverage catalog online-coverage design-system qa user-test feedback'.split()
        for name in names:
            with self.subTest(name=name):
                source = (ROOT / 'docs' / (name + '.md')).read_text(encoding='utf-8')
                lines = source.splitlines()
                html = render_markdown(source)
                tags = Tags(html)
                self.assertIn('h1', tags.tags)
                self.assertEqual(tags.tags.count('table'), sum(table_at(lines, i) for i in range(len(lines))))
                for link in re.findall(r'\]\((https?://[^()\s]+|/[^()\s]*)\)', source):
                    self.assertIn(link, tags.links)
                for text in re.findall(r'^#{1,6}\s+(.+)$', source, flags=re.M):
                    self.assertIn(render_markdown('# ' + text).split('>', 1)[1].rsplit('</h1>', 1)[0], html)


if __name__ == '__main__':
    unittest.main()
