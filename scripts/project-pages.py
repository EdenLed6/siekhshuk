from pathlib import Path
from html import escape
import subprocess

root = Path(__file__).resolve().parents[1]
out = root/'dist/project'
out.mkdir(exist_ok=True)
pages = [
 ('release','מנהל הצוות','גרסה לבדיקה'),
 ('regional-qa','סוכן הקונה','בדיקת שמונה יישובים'),
 ('kiosks','חנויות עצמאיות','מחירוני קיוסקים ומכולות'),
 ('price-ranges','מחירי מוצרים','מקורות לטווח המחירים'),
 ('product','מנהל המוצר','אפיון ודרישות קבלה'),
 ('architecture','ארכיטקט הנתונים','מקורות, כיסוי ועדכונים'),
 ('coverage','נתוני הסניפים','כיסוי לפי רשת ומיקום'),
 ('catalog','נתוני מוצרים','קטלוג ותמונות'),
 ('online-coverage','הזמנות באונליין','חנויות ואזורי משלוח'),
 ('design-system','מעצבת המוצר','מערכת העיצוב'),
 ('qa','QA אוטומטי','אימות מחירים וביצועים'),
 ('user-test','סוכן הקונה','בדיקת מסלול קנייה'),
 ('feedback','תמיכה','יומן משוב ותיקונים'),
]
def wrapper(title,body):
 return '''<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'''+escape(title)+''' · סל מקומי</title><link rel="stylesheet" href="/project/team.css"></head><body><main><nav><a class="home" href="/"><img width="34" height="34" src="/assets/brand.svg" alt="">סל מקומי</a><a href="/project/">חדר הפרויקט</a></nav>'''+body+'</main></body></html>'
tiles = []
for key,role,name in pages:
 path = root/'docs'/(key+'.md')
 if not path.exists(): continue
 source = path.read_text()
 html = subprocess.run(['pandoc','--from=gfm','--to=html5'],input=source,text=True,capture_output=True,check=True).stdout
 page = out/key
 page.mkdir(exist_ok=True)
 (page/'index.html').write_text(wrapper(name,'<article>'+html+'</article>'))
 tiles.append(f'<a class="tile" href="/project/{key}/"><span>{role}</span><strong>{name}</strong><i>←</i></a>')
tiles.insert(4,'<a class="tile" href="/"><span>פיתוח</span><strong>אתר הקניות לבדיקה</strong><i>←</i></a>')
body='<header><div>צוות סל מקומי</div><h1>חדר הפרויקט</h1><p>הגרסה לבדיקה, החלטות המוצר והתוצרים שהצוות מסר.</p><a class="action" href="/">פתיחת האתר לבדיקה ←</a></header><section class="grid">'+''.join(tiles)+'</section>'
if (root/'dist/design-system/index.html').exists():
 body+='<p><a href="/design-system/">תצוגת הרכיבים של מערכת העיצוב ←</a></p>'
(out/'index.html').write_text(wrapper('חדר הפרויקט',body))
(out/'team.css').write_text("""@font-face{font-family:Rubik;src:url('/assets/fonts/rubik-he.woff2');font-weight:300 900}*{box-sizing:border-box}body{margin:0;background:#faf9f5;color:#192e25;font:17px/1.65 Rubik,Arial,sans-serif}main{max-width:1024px;margin:auto;padding:0 24px 56px}nav{display:flex;align-items:center;gap:2rem;min-height:80px;border-bottom:1px solid #d9ded2}a{color:#194d39;text-underline-offset:4px}.home{display:flex;gap:9px;align-items:center;font-weight:700;font-size:24px;text-decoration:none}nav>a:last-child{font-size:15px}header{margin:28px 0;padding:clamp(24px,5vw,52px);background:#e9f0dd;border-radius:24px}header div,.tile span{color:#48604e;font-size:14px;font-weight:600}h1{font-size:clamp(30px,5vw,55px);line-height:1.15;margin:14px 0;letter-spacing:-.035em}header p{margin:12px 0 20px}.action{display:inline-block;background:#194d39;color:white;text-decoration:none;border-radius:10px;padding:10px 18px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:12px}.tile{border:1px solid #d9ded2;padding:18px;border-radius:15px;background:white;text-decoration:none;display:grid;grid-template-columns:1fr auto;gap:4px}.tile span{grid-column:1}.tile strong{grid-column:1;font-size:20px}.tile i{grid-column:2;grid-row:1/3;align-self:center;font-size:22px}.tile:hover{border-color:#194d39}article{background:white;margin-top:24px;border-radius:18px;padding:clamp(18px,4vw,42px);overflow-wrap:anywhere}article table{display:block;border-collapse:collapse;overflow-x:auto;margin:1rem 0}th,td{border:1px solid #d9ded2;padding:7px 11px;text-align:start;vertical-align:top}th{background:#eef3e9}h2{line-height:1.3;margin:1.5em 0 .5em}code{direction:ltr;unicode-bidi:isolate;font-size:.87em}li{margin:.3em 0}a:focus-visible{outline:3px solid #996123;outline-offset:3px}""")
