"""Generate both language editions of the project room from reviewed Markdown."""
from pathlib import Path
from html import escape

from markdown_html import render_markdown

root = Path(__file__).resolve().parents[1]
pages = [
    ('release','מנהל הצוות','גרסה לבדיקה','Team lead','Release notes'),
    ('regional-qa','סוכן הקונה','בדיקת שמונה יישובים','Shopper','Tests in eight locations'),
    ('kiosks','חנויות עצמאיות','מחירוני קיוסקים ומכולות','Local shops','Kiosk and grocery prices'),
    ('price-ranges','מחירי מוצרים','מקורות לטווח המחירים','Product prices','Price range sources'),
    ('product','מנהל המוצר','אפיון ודרישות קבלה','Product manager','Product and acceptance criteria'),
    ('architecture','ארכיטקט הנתונים','מקורות, כיסוי ועדכונים','Data architect','Sources, coverage and updates'),
    ('coverage','נתוני הסניפים','כיסוי לפי רשת ומיקום','Branch directory','Coverage by chain and location'),
    ('catalog','נתוני מוצרים','קטלוג ותמונות','Product data','Catalog and photos'),
    ('online-coverage','הזמנות באונליין','חנויות ואזורי משלוח','Online orders','Stores and delivery areas'),
    ('design-system','מעצבת המוצר','מערכת העיצוב','Product designer','Design system'),
    ('qa','QA אוטומטי','אימות מחירים וביצועים','Quality assurance','Price and performance checks'),
    ('user-test','סוכן הקונה','בדיקת מסלול קנייה','Shopper','Shopping journey tests'),
    ('feedback','תמיכה','יומן משוב ותיקונים','Support','Feedback and fixes'),
]


def wrapper(lang, key, title, body):
    en = lang == 'en'
    brand = 'SiekhShuk' if en else 'שיקשוק'
    room = 'Project room' if en else 'חדר הפרויקט'
    directory = '/en/project/' if en else '/project/'
    alternate = ('/project/' if en else '/en/project/') + (key+'/' if key else '')
    other = 'he' if en else 'en'
    other_label = 'עברית' if en else 'English'
    return f'''<!doctype html><html lang="{lang}" dir="{'ltr' if en else 'rtl'}"><head><meta charset="utf-8"><script src="/language.js"></script><meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(title)} · {brand}</title><link rel="stylesheet" href="/project/team.css"></head><body><main><nav><a class="home" href="/?lang={lang}"><img width="34" height="34" src="/assets/brand.svg" alt="">{brand}</a><a href="{directory}">{room}</a><a lang="{other}" hreflang="{other}" href="{alternate}?lang={other}">{other_label}</a></nav>{body}</main></body></html>'''


def build_language(lang):
    en = lang == 'en'
    base = '/en/' if en else '/'
    out = root/'dist'/base.strip('/')/'project'
    docs = root/'docs'/('en' if en else '')
    home = '/?lang='+lang
    arrow = '→' if en else '←'
    room = 'Project room' if en else 'חדר הפרויקט'
    tiles = []
    for key, he_role, he_name, en_role, en_name in pages:
        role, name = (en_role,en_name) if en else (he_role,he_name)
        source = (docs/(key+'.md')).read_text(encoding='utf-8')
        html = render_markdown(source).replace('href="/"', f'href="{home}"')
        page = out/key
        page.mkdir(parents=True, exist_ok=True)
        (page/'index.html').write_text(wrapper(lang,key,name,'<article>'+html+'</article>'),encoding='utf-8')
        tiles.append(f'<a class="tile" href="{base}project/{key}/"><span>{role}</span><strong>{name}</strong><i aria-hidden="true">{arrow}</i></a>')
    dev, shopping = ('Development','Try the shopping site') if en else ('פיתוח','אתר הקניות לבדיקה')
    tiles.insert(4,f'<a class="tile" href="{home}"><span>{dev}</span><strong>{shopping}</strong><i aria-hidden="true">{arrow}</i></a>')
    team = 'SiekhShuk team' if en else 'צוות שיקשוק'
    intro = 'Release notes, product decisions and team deliverables.' if en else 'הגרסה לבדיקה, החלטות המוצר והתוצרים שהצוות מסר.'
    open_site = 'Open the shopping site' if en else 'פתיחת האתר לבדיקה'
    gallery = 'Explore the design system components' if en else 'תצוגת הרכיבים של מערכת העיצוב'
    body = f'<header><div>{team}</div><h1>{room}</h1><p>{intro}</p><a class="action" href="{home}">{open_site} {arrow}</a></header><section class="grid">{"".join(tiles)}</section>'
    body += f'<p><a href="{base}design-system/">{gallery} {arrow}</a></p>'
    (out/'index.html').write_text(wrapper(lang,'',room,body),encoding='utf-8')


for lang in ('he','en'):
    build_language(lang)
out = root/'dist/project'
(out/'team.css').write_text("""@font-face{font-family:Rubik;src:url('/assets/fonts/rubik-latin.woff2');font-display:swap;font-weight:300 900}@font-face{font-family:Rubik;src:url('/assets/fonts/rubik-he.woff2');font-display:swap;font-weight:300 900;unicode-range:U+0590-05FF,U+FB1D-FB4F}*{box-sizing:border-box}body{margin:0;background:#faf9f5;color:#192e25;font:17px/1.65 Rubik,Arial,sans-serif}main{max-width:1024px;margin:auto;padding:0 24px 56px}nav{display:flex;align-items:center;gap:clamp(8px,3vw,2rem);flex-wrap:wrap;min-height:80px;border-bottom:1px solid #d9ded2}a{color:#194d39;text-underline-offset:4px}.home{display:flex;gap:9px;align-items:center;font-weight:700;font-size:24px;text-decoration:none}nav>a:last-child{font-size:15px;margin-inline-start:auto}header{margin:28px 0;padding:clamp(24px,5vw,52px);background:#e9f0dd;border-radius:24px}header div,.tile span{color:#48604e;font-size:14px;font-weight:600}h1{font-size:clamp(30px,5vw,55px);line-height:1.15;margin:14px 0;letter-spacing:-.035em}header p{margin:12px 0 20px}.action{display:inline-block;background:#194d39;color:white;text-decoration:none;border-radius:10px;padding:10px 18px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:12px}.tile{border:1px solid #d9ded2;padding:18px;border-radius:15px;background:white;text-decoration:none;display:grid;grid-template-columns:1fr auto;gap:4px}.tile span{grid-column:1}.tile strong{grid-column:1;font-size:20px}.tile i{grid-column:2;grid-row:1/3;align-self:center;font-size:22px}.tile:hover{border-color:#194d39}article{background:white;margin-top:24px;border-radius:18px;padding:clamp(18px,4vw,42px);overflow-wrap:anywhere}article table{display:block;border-collapse:collapse;overflow-x:auto;margin:1rem 0}th,td{border:1px solid #d9ded2;padding:7px 11px;text-align:start;vertical-align:top}th{background:#eef3e9}h2{line-height:1.3;margin:1.5em 0 .5em}article pre{max-inline-size:100%;overflow-x:auto;direction:ltr;text-align:left}code{direction:ltr;unicode-bidi:isolate;font-size:.87em}li{margin:.3em 0}a:focus-visible{outline:3px solid #996123;outline-offset:3px}""")
