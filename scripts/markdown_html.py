"""Small, dependency-free Markdown renderer for the project's documentation.

Supports the documented subset, not the entire CommonMark/GFM specification.
Raw HTML is deliberately escaped. Only HTTP(S) and relative links are allowed.
"""
import re
from html import escape
from urllib.parse import urlsplit

INLINE = re.compile(
    r'(?P<escaped>\\[\\\x60*_\[\]~|])|'
    r'(?P<code>\x60+)(?P<literal>.+?)(?P=code)(?!\x60)|'
    r'(?P<link>!?\[(?:\\.|[^\]\\])*\]\((?:\\.|[^()\\]|\([^()]*\))*\))|'
    r'(?P<auto><https?://[^<>\s]+>)|'
    r'(?P<strong>\*\*(?=\S).+?(?<=\S)\*\*|__(?=\S).+?(?<=\S)__)|'
    r'(?P<strike>~~(?=\S).+?(?<=\S)~~)|'
    r'(?P<em>\*(?=\S)[^*]+?(?<=\S)\*|(?<!\w)_(?=\S)[^_]+?(?<=\S)_(?!\w))'
)
LINK = re.compile(r'(!?)\[((?:\\.|[^\]\\])*)\]\((.*)\)$')
HEADING = re.compile(r'^ {0,3}(#{1,6})\s+(.+?)\s*$')
LIST = re.compile(r'^ {0,3}([-+*]|\d+[.)])\s+(.+)$')
FENCE = re.compile(r'^ {0,3}(\x60{3,}|~{3,})\s*([\w+-]*)\s*$')
RULE = re.compile(r'^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$')

def safe_url(value):
    value = value.strip()
    if value.startswith('<') and value.endswith('>'):
        value = value[1:-1]
    if not value or any(ord(c) < 32 or c == '\\' for c in value):
        return None
    try:
        parsed = urlsplit(value)
    except ValueError:
        return None
    if value.startswith('//') or parsed.scheme.lower() not in ('', 'http', 'https'):
        return None
    return value

def inline(source, depth=0):
    if depth > 16:
        return escape(source)
    result = []
    last = 0
    for match in INLINE.finditer(source):
        result.append(escape(source[last:match.start()]))
        raw = match.group()
        if match.group('escaped'):
            result.append(escape(raw[1:]))
        elif match.group('code'):
            value = match.group('literal')
            if value.startswith(' ') and value.endswith(' ') and value.strip():
                value = value[1:-1]
            result.append('<code>' + escape(value) + '</code>')
        elif match.group('link'):
            image, label, dest = LINK.fullmatch(raw).groups()
            url = safe_url(dest)
            if url is None:
                result.append(escape(raw))
            elif image:
                result.append('<img src="' + escape(url, quote=True) + '" alt="' + escape(label, quote=True) + '">')
            else:
                result.append('<a href="' + escape(url, quote=True) + '">' + inline(label, depth+1) + '</a>')
        elif match.group('auto'):
            url = safe_url(raw[1:-1])
            result.append('<a href="' + escape(url, quote=True) + '">' + escape(url) + '</a>' if url else escape(raw))
        else:
            tag, width = ('strong', 2) if match.group('strong') else ('del', 2) if match.group('strike') else ('em', 1)
            result.append('<' + tag + '>' + inline(raw[width:-width], depth+1) + '</' + tag + '>')
        last = match.end()
    result.append(escape(source[last:]))
    return ''.join(result)

def cells(line):
    line = line.strip()
    if line.startswith('|'):
        line = line[1:]
    if line.endswith('|') and not line.endswith(r'\|'):
        line = line[:-1]
    # Escaped pipes and pipes inside inline code do not split a cell.
    parts, chunk, tick = [], [], 0
    i = 0
    while i < len(line):
        c = line[i]
        if c == '\\' and i+1 < len(line):
            chunk.append(line[i:i+2]); i += 2; continue
        if c == '\x60':
            j = i+1
            while j < len(line) and line[j] == '\x60':
                j += 1
            n = j-i
            tick = n if tick == 0 else 0 if tick == n else tick
            chunk.append(line[i:j]); i = j; continue
        if c == '|' and not tick:
            parts.append(''.join(chunk).strip()); chunk = []
        else:
            chunk.append(c)
        i += 1
    parts.append(''.join(chunk).strip())
    return parts

def table_at(lines, i):
    if i+1 >= len(lines) or '|' not in lines[i] or '|' not in lines[i+1]:
        return False
    headers, sep = cells(lines[i]), cells(lines[i+1])
    return len(headers) == len(sep) and all(re.fullmatch(r':?-{3,}:?', s) for s in sep)

def render_markdown(source):
    lines = source.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    out = []
    i = 0
    def starts_block(j):
        line = lines[j]
        return bool(not line.strip() or HEADING.match(line) or FENCE.match(line)
                    or RULE.match(line) or LIST.match(line) or line.lstrip().startswith('>') or table_at(lines, j))
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1; continue
        fence = FENCE.match(line)
        if fence:
            mark, lang = fence.groups()
            i += 1; body = []
            while i < len(lines) and not re.fullmatch(r' {0,3}' + re.escape(mark[0]) + '{' + str(len(mark)) + r',}\s*', lines[i]):
                body.append(lines[i]); i += 1
            if i < len(lines):
                i += 1
            cls = ' class="language-' + escape(lang, quote=True) + '"' if lang else ''
            out.append('<pre><code' + cls + '>' + escape('\n'.join(body) + ('\n' if body else '')) + '</code></pre>')
            continue
        heading = HEADING.match(line)
        if heading:
            level, label = heading.groups()
            n = len(level)
            out.append(f'<h{n}>' + inline(re.sub(r'\s+#+\s*$', '', label)) + f'</h{n}>')
            i += 1; continue
        if RULE.match(line):
            out.append('<hr>'); i += 1; continue
        if table_at(lines, i):
            headers = cells(line)
            i += 2
            out.append('<table><thead><tr>' + ''.join('<th scope="col">' + inline(c) + '</th>' for c in headers) + '</tr></thead><tbody>')
            while i < len(lines) and lines[i].strip() and '|' in lines[i] and not table_at(lines, i) and not HEADING.match(lines[i]) and not LIST.match(lines[i]):
                row = cells(lines[i])
                if len(row) != len(headers):
                    break
                out.append('<tr>' + ''.join('<td>' + inline(c) + '</td>' for c in row) + '</tr>')
                i += 1
            out.append('</tbody></table>'); continue
        item = LIST.match(line)
        if item:
            marker = item.group(1)
            ordered = marker[0].isdigit()
            tag = 'ol' if ordered else 'ul'
            start = f' start="{int(marker[:-1])}"' if ordered and int(marker[:-1]) != 1 else ''
            out.append('<' + tag + start + '>')
            while i < len(lines):
                item = LIST.match(lines[i])
                if not item or item.group(1)[0].isdigit() != ordered:
                    break
                out.append('<li>' + inline(item.group(2)) + '</li>')
                i += 1
            out.append('</' + tag + '>'); continue
        if line.lstrip().startswith('>'):
            body = []
            while i < len(lines) and lines[i].lstrip().startswith('>'):
                body.append(re.sub(r'^\s*>\s?', '', lines[i])); i += 1
            out.append('<blockquote>' + render_markdown('\n'.join(body)) + '</blockquote>'); continue
        paragraph = [line.strip()]
        i += 1
        while i < len(lines) and not starts_block(i):
            paragraph.append(lines[i].strip()); i += 1
        out.append('<p>' + inline(' '.join(paragraph)) + '</p>')
    return '\n'.join(out) + '\n'
