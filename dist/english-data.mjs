import {localityNamesEn} from './english-localities.mjs';

// Preserve identifiers and source spelling internally. English labels and search aliases are presentation data.
const hebrew=/[א-ת]/;
const fold=s=>String(s??'').normalize('NFKC').replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u200e\u200f]/gu,'')
  .replace(/["״׳'`]/g,'').replace(/[־–—-]/g,' ').replace(/\s+/gu,' ').trim().toLowerCase();
const enKey=s=>fold(s).replace(/[^a-z0-9]/g,'');
const words=new Map();
const sourceTerms=new Map();

function labels(lines,{search=true}={}) {
  for(const line of lines.trim().split('\n')) {
    const [source,english]=line.trim().split('|');
    if(!english)continue;
    for(const synonym of source.split(';')){
      const key=fold(synonym);
      words.set(key,english);
    }
    if(search && !sourceTerms.has(fold(english)))sourceTerms.set(fold(english),source.split(';')[0]);
  }
}

// Exact catalog names come before individual terms. No change of weight, flavor, dietary claim or barcode.
labels(`
חלב טרי 3% מהדרין|Fresh milk 3% (Mehadrin)
ספגטי|Spaghetti
קוטג׳ 5% מהדרין|Cottage cheese 5% (Mehadrin)
במבה קלאסית|Classic Bamba
אורז בסמטי|Basmati rice
לחם אחיד פרוס|Sliced standard wheat bread
קוקה קולה|Coca-Cola
גבינה לבנה 5%|White cheese 5%
ביסלי פלאפל|Bissli Falafel
יוגורט ביו טבעי 3%|Plain Bio yogurt 3%
טחינה גולמית|Tahini paste
פתיתים אפויים בצורת אורז|Baked rice-shaped ptitim
קפה נמס|Instant coffee
תה קלאסיק|Classic tea
חומוס|Hummus
בייגלה שמיניות קטנות|Mini pretzel twists
שמן קנולה|Canola oil
קורנפלקס של אלופים|Telma Corn Flakes of Champions
שוקולד פרה מריר|Elite Para dark chocolate
סודה|Soda water
לחמית חיטה מלאה|Whole wheat Lachmit crispbread
קוסקוס בינוני|Medium couscous
אורז מלא ארוך|Long-grain brown rice
במבה במילוי קרם נוגט|Bamba with nougat filling
קפה טורקי|Turkish coffee
חלב עמיד 3%|UHT milk 3%
גבינת עמק גאודה פרוסה|Sliced Emek Gouda cheese
תפוזים בתפזורת|Loose oranges
תפוזים ברשת|Netted oranges
תפוזים לסחיטה|Juicing oranges
תפוזים לסחיטה ברשת|Netted juicing oranges
תפוזים אורגניים בתפזורת|Loose organic oranges
תפוזי דם|Blood oranges
תפוז טבורי|Navel oranges
תפוז סיני|Kumquats
לימונים בתפזורת|Loose lemons
בננות בתפזורת|Loose bananas
אבוקדו בתפזורת|Loose avocados
תפוח פינק ליידי בתפזורת|Loose Pink Lady apples
עגבניות בתפזורת|Loose tomatoes
מלפפונים בתפזורת|Loose cucumbers
גזר בתפזורת|Loose carrots
תפוחי אדמה בתפזורת|Loose potatoes
בצל בתפזורת|Loose onions
בצל סגול בתפזורת|Loose red onions
אגסים בתפזורת|Loose pears
מוצרים נוספים|Other products
טיפוח והיגיינה|Personal care
מזווה|Pantry
חטיפים ומתוקים|Snacks and sweets
לבית ולניקיון|Household and cleaning
משקאות|Drinks
חלב וביצים|Dairy and eggs
בשר ודגים|Meat and fish
פירות וירקות|Fruit and vegetables
לחם ומאפים|Bread and baked goods
סלטים וממרחים|Salads and spreads
קפה ותה|Coffee and tea
קפואים|Frozen food
תינוקות|Baby products
פירות טריים|Fresh fruit
צילום להמחשה של הזן|Illustrative photo of the variety
צילום להמחשה של הפרי או הירק|Illustrative produce photo
צילום מייצג של הפרי|Illustrative fruit photo
צילום מייצג של תפוזים|Illustrative photo of oranges
צילום מייצג של תפוזים ברשת|Illustrative photo of netted oranges
לפי ק״ג|per kg
סניפים פיזיים מדווחים ברחבי הארץ|Reporting stores across Israel
מחירון שופרסל אונליין לפני דמי משלוח|Shufersal online prices before delivery
מרשם הכתובות · גרסאות לעם|Address register · Girsot LaAm
סופרמרקט|Supermarket
מגשי פירות|Fruit platters
חלב תנובה|Tnuva milk
מיץ תפוזים|Orange juice
לחם לבן|White bread
לחם מלא|Whole wheat bread
לחם שיפון|Rye bread
לחם פרוס|Sliced bread
חלב טרי|Fresh milk
חלב עמיד|UHT milk
חלב סויה|Soy milk
חלב שקדים|Almond milk
משקה שקדים|Almond drink
משקה סויה|Soy drink
חלב דל לקטוז;חלב מופחת לקטוז|Low-lactose milk
דל לקטוז;מופחת לקטוז|Low-lactose
ללא תוספת סוכר;ללא תוספות סוכר|No added sugar
ללא חומרים משמרים|No preservatives
ללא צבעי מאכל|No food colouring
ללא שומן|Fat-free
דל שומן;דלת שומן|Low-fat
מופחת שומן;מופחתת שומן|Reduced-fat
ללא מלח|Salt-free
מופחת נתרן;דל נתרן|Low-sodium
מועשר בסידן;מועשרת בסידן|Calcium-enriched
מועשר בחלבון;מועשרת בחלבון|Protein-enriched
שיבולת שועל|Oats
משקה שיבולת שועל|Oat drink
קוטג׳;קוטג|Cottage cheese
גבינה צהובה|Yellow cheese
גבינה לבנה|White cheese
גבינת שמנת|Cream cheese
גבינת עיזים|Goat cheese
ביצים חופש;ביצי חופש|Free-range eggs
אומגה|Omega
חמאת בוטנים|Peanut butter
שמן זית|Olive oil
תפוחי אדמה;תפוח אדמה;תפו״א|Potatoes
תפוח עץ;תפוחי עץ|Apples
מוצרי חלב|Dairy products
חלב מרוכז|Condensed milk
שוקולד חלב|Milk chocolate
שוקולד מריר|Dark chocolate
שוקולד לבן|White chocolate
פצפוצי שוקולד|Chocolate chips
מים מינרליים|Mineral water
מים מוגזים|Sparkling water
משקה מוגז|Fizzy drink
יין לבן|White wine
יין אדום|Red wine
קמח חיטה|Wheat flour
קמח כוסמין|Spelt flour
חיטה מלאה|Whole wheat
סוכר חום|Brown sugar
אבקת סוכר|Icing sugar
אבקת אפייה;אבקת אפיה|Baking powder
אבקת אפייה ללא גלוטן;אבקת אפיה ללא גלוטן|Gluten-free baking powder
תערובת אפייה;תערובת אפיה|Baking mix
לאפייה;לאפיה|For baking
שמרים יבשים אינסטנט|Instant dry yeast
רסק עגבניות|Tomato paste
רוטב עגבניות|Tomato sauce
רוטב סויה|Soy sauce
חזה עוף|Chicken breast
בשר בקר|Beef
בשר טחון|Ground meat
פתיתי שיבולת שועל|Rolled oats
אטריות אורז|Rice noodles
גבינה מותכת|Processed cheese
ללא סוכר;נטול סוכר;נטולת סוכר;נטולי סוכר;נטולות סוכר|Sugar-free
ללא גלוטן;נטול גלוטן;נטולת גלוטן;נטולי גלוטן;נטולות גלוטן|Gluten-free
ללא לקטוז;נטול לקטוז;נטולת לקטוז;נטולי לקטוז;נטולות לקטוז|Lactose-free
נייר טואלט|Toilet paper
נייר סופג|Paper towels
נייר אפייה;נייר אפיה|Baking paper
נוזל כלים|Dishwashing liquid
נוזל כביסה|Laundry detergent
אבקת כביסה|Laundry powder
מרכך כביסה|Fabric softener
משחת שיניים|Toothpaste
מברשת שיניים|Toothbrush
מי פה|Mouthwash
מי פנים|Facial toner
ג׳ל רחצה|Shower gel
סבון כלים|Dish soap
קרם לחות|Moisturizer
קרם הגנה|Sunscreen
מגבונים לחים|Wet wipes
מטליות לחות|Wet cloths
חטיף בוטנים|Peanut snack
חטיף שוקולד|Chocolate bar
עוגיות חמאה|Butter cookies
סוכר וניל|Vanilla sugar
חלב;חלבית|Milk
גבינה;גבינת;גבינות|Cheese
יוגורט|Yogurt
ביצים;ביצי;ביצה|Eggs
לחם|Bread
אורז|Rice
פסטה|Pasta
קמח|Flour
עוף|Chicken
תפוז;תפוזים;תפוזי|Oranges
מיץ|Juice
נקטר|Nectar
אגס;אגסים|Pears
תפוח;תפוחים;תפוחי|Apples
בננה;בננות|Bananas
לימון;לימונים;לימוני|Lemons
אבוקדו|Avocado
עגבניה;עגבנייה;עגבניות|Tomatoes
מלפפון;מלפפונים|Cucumbers
גזר|Carrots
בצל|Onions
סגול;סגולה|Purple
גמבה|Sweet pepper
אשכולית;אשכוליות|Grapefruit
אבטיח|Watermelon
מלון|Melon
תות;תותים|Strawberries
פטל|Raspberries
דובדבן;דובדבנים|Cherries
מנגו|Mango
אננס|Pineapple
קוקוס|Coconut
ענבים|Grapes
אוכמניות|Blueberries
אפרסק|Peach
משמש|Apricot
שזיף|Plum
קיווי|Kiwi
רימון|Pomegranate
חציל;חצילים|Eggplant
קישוא;קישואים|Zucchini
חסה|Lettuce
פטריות|Mushrooms
כרובית|Cauliflower
כרוב|Cabbage
ברוקולי|Broccoli
תרד|Spinach
סלק|Beetroot
חמאה|Butter
שמנת|Cream
חלבון|Protein
מעדן;מעדני|Dessert
מוצרלה|Mozzarella
בולגרית|Bulgarian
פטה|Feta
צ׳דר|Cheddar
פרמזן|Parmesan
עזים;עיזים|Goat
בקר|Beef
כבש|Lamb
הודו|Turkey
נקניק;נקניקים|Sausage
נקניקיות|Sausages
שניצל|Schnitzel
המבורגר|Hamburger
קציצות|Patties
טונה|Tuna
סרדינים|Sardines
סלמון|Salmon
דג;דגים|Fish
רוטב|Sauce
ממרח|Spread
קטשופ|Ketchup
מיונז|Mayonnaise
חרדל|Mustard
חומץ|Vinegar
טחינה|Tahini
חמוצים|Pickles
זית;זיתים|Olives
ריבה|Jam
קונפיטורה|Preserves
מרק|Soup
אפונה|Peas
עדשים|Lentils
שעועית|Beans
תירס|Corn
שיבולת|Oat
סויה|Soy
חיטה|Wheat
כוסמין|Spelt
שיפון|Rye
דגנים|Cereal
קורנפלקס|Corn flakes
גרנולה|Granola
קוסקוס|Couscous
פתיתים|Ptitim
נודלס|Noodles
אטריות|Noodles
קרקר;קרקרים|Crackers
פריכיות|Rice cakes
לחמניות;לחמניה|Rolls
פיתה;פיתות|Pita
בגט|Baguette
טורטיה|Tortilla
מצה;מצות|Matzo
שמן|Oil
קנולה|Canola
מלח|Salt
סוכר|Sugar
דבש|Honey
סילאן|Date syrup
אבקת|Powdered
אגוז;אגוזים|Nuts
שקדים|Almonds
בוטנים|Peanuts
פיסטוק|Pistachio
קשיו|Cashews
חמניה|Sunflower
שומשום|Sesame
גרעינים|Seeds
צימוקים|Raisins
תמרים|Dates
עשבי תיבול|Herbs
תבלין;תבלינים;תבליני|Spices
פלפל|Pepper
שום|Garlic
בזיליקום|Basil
אורגנו|Oregano
טימין|Thyme
קינמון|Cinnamon
כורכום|Turmeric
כמון|Cumin
פפריקה|Paprika
נענע;מנטה|Mint
ג׳ינג׳ר|Ginger
וניל|Vanilla
קקאו|Cocoa
קרמל|Caramel
שוקולד|Chocolate
עוגת;עוגה|Cake
עוגות|Cakes
עוגיות|Cookies
וופל;ופל;וופלים|Wafers
גלידה;גלידת|Ice cream
ביסקוויטים|Biscuits
מרשמלו|Marshmallows
מסטיק|Chewing gum
סוכריות|Candy
חטיף|Snack
בייגלה|Pretzels
פופקורן|Popcorn
צ׳יפס|Chips
במבה|Bamba
ביסלי|Bissli
שוקו|Chocolate milk
קפה|Coffee
תה|Tea
אספרסו|Espresso
קפסולות|Capsules
משקה|Drink
מים|Water
יין|Wine
בירה|Beer
וודקה|Vodka
וויסקי|Whisky
ליקר|Liqueur
תרכיז|Concentrate
סירופ|Syrup
לימונדה|Lemonade
בטעם|Flavored
בניחוח|Scented
במילוי|Filled with
בתוספת;עם|With
ללא;בלי|Without
דל|Low
דק;דקה|Thin
קטן;קטנה;קטנות|Small
גדול;גדולה;גדולות|Large
ענק|Jumbo
בינוני|Medium
ארוך|Long
קלאסי;קלאסית|Classic
אורגני;אורגניות;אורגנית;אורגניים|Organic
טרי;טרייה;טריה;טריים|Fresh
טבעי;טבעית|Natural
מהדרין|Mehadrin
כשר|Kosher
לפסח|For Passover
פרווה|Pareve
חלבי|Dairy
צמחוני|Vegetarian
טבעוני;טבעונית;טבעוניים;טבעוניות|Vegan
קלוי|Roasted
חלוט|Blanched
קפוא;קפואה|Frozen
מצונן|Chilled
מעושן|Smoked
מלוח;מלוחים|Salted
מתוק;מתוקה|Sweet
חריף;חריפה|Hot
מריר|Dark
טחון;טחונה|Ground
מלא;מלאה|Whole
רך;רכה|Soft
קשה|Hard
פרוס;פרוסה|Sliced
דיאט;דיאטטי|Diet
לייט|Light
אדום;אדומה;אדומים|Red
לבן;לבנה;לבנים|White
שחור;שחורה;שחורים|Black
ירוק;ירוקה;ירוקים|Green
צהוב;צהובה|Yellow
חום;חומה|Brown
כחול;כחולה|Blue
ורוד;ורודה|Pink
שקוף|Clear
כסף|Silver
זהב|Gold
כתום|Orange
תערובת;מיקס|Mix
פיצה|Pizza
סלט|Salad
מחית|Purée
פלאפל|Falafel
בסמטי|Basmati
אפויים;אפוי|Baked
במשקל;בתפזורת|Loose
ברשת|Netted
לסחיטה|For juicing
צרור|Bunch
מארז;חבילה|Pack
אריזה|Package
זוג|Pair
שלישיית;שלישיה|Set of three
מאגדת|Multipack
יחידה;יחידות;יח|units
גרם;גר;ג|g
ק״ג;קג;קילו;קילוגרם|kg
מ״ל;מל;מיליליטר|ml
ליטר;ליטרים;ל׳|L
ס״מ;סמ|cm
מטר|m
בקבוק|Bottle
פחית|Can
קופסה|Box
שקית|Bag
שקיות|Bags
גלילים|Rolls
גליל|Roll
שקיקים|Bags
שקיק|Bag
זכוכית|Glass
פלסטיק|Plastic
נירוסטה|Stainless steel
מיני|Mini
סט|Set
פרימיום|Premium
כללי|General
מוצרי|Products
נייר|Paper
מפיות|Napkins
מטליות|Cloths
לרצפה;רצפה|Floor
כלים|Dishes
נוזל|Liquid
לניקוי|For cleaning
לחות|Moisture
כביסה|Laundry
מברשת|Brush
צלחות;צלחת|Plate
כוס;כוסות|Cup
תיק|Bag
נרות;נר|Candle
תבנית|Pan
סבון|Soap
שמפו|Shampoo
מרכך|Conditioner
לשיער;שיער|Hair
גוף|Body
רחצה|Bath
קרם|Cream
שפתון|Lipstick
שפתיים|Lips
צבע|Color
לק|Nail polish
עפרון;עיפרון|Pencil
סרום|Serum
מסכה|Mask
סומק|Blush
ספריי|Spray
ג׳ל;גל|Gel
נשים;לאישה|Women
גבר;לגבר|Men
ילדים;לילדים|Kids
תינוק|Baby
בייבי|Baby
חיתולים;חיתולי|Diapers
מגבונים|Wipes
תחבושות|Pads
מוליך|Applicator
שיניים|Teeth
בלון|Balloon
פיקדון;פקדון|Deposit
פרש|Fresh
אקסטרה|Extra
גלוטן|Gluten
לקטוז|Lactose
`);

labels(`
תנובה|Tnuva
אסם;אוסם|Osem
שופרסל|Shufersal
שופרסל דיל|Shufersal Deal
שופרסל אקספרס|Shufersal Express
שופרסל שלי|Shufersal Sheli
שופרסל אונליין|Shufersal Online
רמי לוי|Rami Levy
רמי לוי באינטרנט|Rami Levy Online
רמי לוי שיווק השקמה|Rami Levy Shivuk Hashikma
קרפור|Carrefour
ויקטורי|Victory
קשת טעמים|Keshet Teamim
טיב טעם|Tiv Taam
מחסני השוק|Mahsanei HaShuk
חצי חינם|Hatzi Hinam
יוחננוף;מ. יוחננוף ובניו|Yochananof
פורמן|Furman
אושר עד|Osher Ad
בר-כל|Bar Kol
סופר ספיר|Super Sapir
ספיר בשכונה|Sapir BaShkhuna
ספיר סיטי|Sapir City
ספיר פלוס|Sapir Plus
רשת ברקת|Bareket
יש חסד|Yesh Hesed
יש בשכונה;ישבשכונה|Yesh BaShkhuna
משנת יוסף|Mishnat Yosef
יוניברס|Universe
סיטי מרקט|City Market
סופר יודה|Super Yuda
אלונית מיני סופר|Alonit Mini Super
אלמשהדאוי קינג סטור בע״מ|Almashhadawi King Store Ltd.
גוד פארם|Good Pharm
סופר פארם ישראל|Super-Pharm Israel
סטופמרקט|Stop Market
שוק העיר|Shuk HaIr
שערי רווחה|Shaarei Revaha
נטו בשכונה|Neto BaShkhuna
נטו חיסכון|Neto Hisachon
פרש מרקט|Freshmarket
מחסני השוק בסיטי|Mahsanei HaShuk City
מחסני השוק בשבילך|Mahsanei HaShuk Bishvilcha
המרקט|HaMarket
אקספרס מהדרין|Express Mehadrin
וולט|Wolt
וולט מרקט|Wolt Market
ח. כהן|H. Cohen
מרכז משלוחים רובוטי צפון|Northern automated delivery centre
מרכז משלוחים רובוטי מרכז|Central automated delivery centre
מרלוג אינטרנט|Online distribution centre
רחוב;רח׳|Street
שדרות|Sderot
דרך|Road
כיכר|Square
סניף|Branch
דרום|South
צפון|North
מערב|West
מזרח|East
מרכז|Center
בע״מ;בעמ|Ltd.
תעשיות|Industries
שיווק|Marketing
מזון|Foods
שכונה|Neighborhood
מרמורק|Marmorek
רוטשילד|Rothschild
הרצל|Herzl
דיזנגוף|Dizengoff
אבן גבירול|Ibn Gabirol
בן גוריון|Ben Gurion
בן יהודה|Ben Yehuda
אלנבי|Allenby
ביאליק|Bialik
הירקון|HaYarkon
העצמאות|HaAtzmaut
ארלוזורוב|Arlozorov
ויצמן|Weizmann
אגריפס|Agripas
פלורנטין|Florentin
יגאל אלון|Yigal Allon
יד אליהו|Yad Eliyahu
תלפיות|Talpiot
הדר הכרמל|Hadar HaCarmel
לב העיר|Lev HaIr
בן ציון|Ben Zion
לה גוארדיה|LaGuardia
קריית אליעזר|Kiryat Eliezer
וולפסון|Wolfson
קריון|Kiryon
פולג|Poleg
חוצות המפרץ|Hutzot HaMifratz
אונליין|Online
שירה מרקט|Shira Market
שלומית מרקט|Shlomit Market
הסלסילה שלי|HaSalsila Sheli
צרכניית עמית ואפיק|Amit & Afik Grocery
צרכנית בן עמי|Ben Ami Grocery
מכולת שלום ובניו|Shalom & Sons Grocery
מרכול יד מרדכי|Yad Mordechai Grocery
מפגש יד מרדכי|Mifgash Yad Mordechai
מרקט בכפר כרמיה|Market BaKfar Karmia
סוויט 365|Sweet 365
7 אקספרס|7 Express
מרקט טיים|Market Time
סרוויס פוינט|Service Point
מאסטופ|Mustop
פיצוחי הנשיא|Pitzuchai HaNasi
עולם של מוצרים בשכונה|Olam Shel Mutzarim BaShkhuna
סוגת|Sugat
שטראוס|Strauss
ברמן|Berman
אנג׳ל|Angel
דנונה|Danone
אחוה;אחווה|Achva
עלית|Elite
ויסוצקי|Wissotzky
אחלה|Achla
עץ הזית|Etz HaZayit
תלמה|Telma
שוופס|Schweppes
פריניב|Priniv
קריסטל|Crystal
פריגת|Prigat
תפוזינה|Tapuzina
ספרינג|Spring
מירינדה|Mirinda
ג׳אמפ|Jump
פאנטה|Fanta
קינלי|Kinley
פפסי|Pepsi
יפאורה|Jafora
טמפו|Tempo
סנו|Sano
מיה|Maya
אסתי לאודר|Estée Lauder
לוריאל|L'Oréal
לנקום|Lancôme
רבלון|Revlon
קליניק|Clinique
קרליין|Careline
סנפרוסט|Sunfrost
זוגלובק|Soglowek
פישר|Fischer
קולגייט|Colgate
האגיס|Huggies
קוטקס|Kotex
בייביסיטר|Babysitter
קולגייט פלמוליב|Colgate-Palmolive
יוניליוור|Unilever
רקיט בנקיזר|Reckitt Benckiser
טירת צבי|Tirat Zvi
פריניר|Prinir
וילי פוד|Willi-Food
כרמית|Carmit
תבליני מימון|Maimon's Spices
מחלבות גד|Gad Dairy
הנמל|HaNamal
טעמן|Taaman
מרינה|Marina
הנקל|Henkel
אסם תעשיות מזון בע״מ|Osem Food Industries Ltd.
טיבון ויל|Tivon Veal
שקמה|Shikma
שקית גופיה|Carrier bag
שקיות אשפה|Trash bags
שקיות מזון|Food bags
פח אשפה|Trash bin
אבקת מרק|Soup powder
חליטת צמחים|Herbal infusion
נוטלה|Nutella
אוראו|Oreo
לואקר|Loacker
פררו רושה|Ferrero Rocher
שוקובו|Chocobo
מגנום|Magnum
דוריטוס|Doritos
פרינגלס|Pringles
לואיזה|Lemon verbena
קמומיל|Chamomile
בקבוק אקולוגי|Eco bottle
ידיים|Hands
פנים|Face
רפש|Slime
קרקר זהב|Golden cracker
מוזלי|Muesli
מרוכז|Concentrated
תירס גמדי|Baby corn
קמח תופח|Self-raising flour
אייס קפה|Iced coffee
מעדני חלב|Dairy desserts
שפופרת|Tube
כפפות|Gloves
מברשות|Brushes
מראה|Mirror
מזרון|Mattress
פיג׳מה|Pajamas
מידה|Size
שמיכה|Blanket
תחבושות לשתן|Incontinence pads
חיתולי שחיה|Swim diapers
ביס|Bite-size
מחמצת|Sourdough
פיתות|Pitas
טמפוני;טמפונים|Tampons
מטליות מיקרופייבר|Microfiber cloths
מגבת;מגבות|Towels
אורז יסמין|Jasmine rice
אורז פרסי|Persian rice
גרגרים;גרגירי|Grains
גרגירי חומוס|Chickpeas
מיץ לימון|Lemon juice
מיץ תפוחים|Apple juice
נוזל לניקוי רצפות|Floor cleaner
אורז עגול|Short-grain rice
אורז ארוך|Long-grain rice
רביעיית|Set of four
שישיית|Set of six
סנדוויץ׳|Sandwich
פתי בר|Petit Beurre
חמאת שקדים|Almond butter
מים בטעמים|Flavored water
לחמניות המבורגר|Burger buns
אבקת קקאו|Cocoa powder
שוקולד צ׳יפס|Chocolate chips
חלב קוקוס|Coconut milk
ביצה קשה|Boiled egg
`);

labels(`
טעם;בטעם|Flavor
פירות|Fruit
ירקות|Vegetables
ירק|Vegetable
טעמי|Flavors
יבש;יבשה;יבשים;יבשות|Dried
בשמן|In oil
פרי|Fruit
חטיפי|Snacks
אגוזי|Nuts
טבעות|Rings
נטו|Net
שקל|Shekel
בשר|Meat
פסטרמה|Pastrami
פילה|Fillet
נתחי;נתח|Cuts
קבב|Kebab
סלמי|Salami
נקניקיות|Sausages
שניצלונים|Mini schnitzels
הרינג|Herring
מגש;מגשים|Tray
גרעיני חמנייה;גרעיני חמניה|Sunflower seeds
גרעיני דלעת|Pumpkin seeds
גרעיני;זרעי;זרעים|Seeds
שקד|Almond
אגוזי לוז|Hazelnuts
שומן|Fat
אחוזי שומן|Milk fat
חטיפי דגנים|Cereal bars
תות שדה|Strawberry
פרוסות|Slices
פרוסות גבינה|Cheese slices
חלה|Challah
בורקס|Burekas
דגני בוקר|Breakfast cereal
בצק|Dough
בצק עלים|Puff pastry
בצק פילו|Filo pastry
חמאת|Butter
חליטת|Infusion
שק|Bag
עגול;עגולה|Round
גריל|Grill
קוביות|Cubes
פירות יער|Berries
כוסמת|Buckwheat
כריות|Pillows
קופסת;קופסא|Box
בסגנון|Style
מילוי|Filling
מצופה;בציפוי|Coated
סושי|Sushi
ביסקוויט;ביסקויט|Biscuit
ברביקיו|Barbecue
קברנה|Cabernet
תיבול|Seasoning
צנצנת|Jar
להכנת|For making
לחיץ|Squeeze
מוס|Mousse
שמיר|Dill
נמס|Instant
תמר|Date
רביעייה|4-pack
רוזה|Rosé
ריבת|Jam
טופי|Toffee
קלויים;קלוי|Roasted
שלישייה|3-pack
שלם;שלמה;שלמים|Whole
שמרים|Yeast
טורקי|Turkish
פקאן|Pecan
חמוציות|Cranberries
שימורי|Canned
במלח|Salted
אבקה|Powder
פולי קפה|Coffee beans
פירורי לחם|Breadcrumbs
צילי;צ׳ילי|Chili
לקט|Mix
קלוף;קלופים;קלופה|Peeled
שרי|Cherry
פנה|Penne
חלבה;חלוה|Halva
קינואה|Quinoa
מרוקאי|Moroccan
תמצית|Extract
דקות|Minutes
טופו|Tofu
סלרי|Celery
כדורי|Balls
ביתי;ביתית|Homestyle
מרלו|Merlot
קריספי|Crispy
מיכל|Container
בצורת|Shaped like
גאודה|Gouda
אמנטל|Emmental
אדאם|Edam
צ׳דר|Cheddar
בולגרית|Bulgarian-style cheese
צפתית|Tzfat-style cheese
גבינת עיזים;גבינת עזים|Goat cheese
כבשים|Sheep
רוקפור|Roquefort
פרמזן;פרמז׳ן|Parmesan
קילוגרם;ק״ג;קג|kg
ליטר|L
מטרים;מטר|m
גרם;גר|g
מ״ל;מיליליטר|ml
יחידות;יחידה;יח;יח׳|units
ס״מ|cm
במארז|In a pack
בשקית|Bagged
ארוז;ארוזה;ארוזים;ארוזות|Packed
קר;קרה|Cold
חם;חמה|Hot
קל;קלה|Light
חצי|Half
קולה|Cola
זירו|Zero
ביו|Bio
ויטמין|Vitamin
יום|Day
לילה|Night
עור|Skin
לעור|For skin
שיער|Hair
לשיער|For hair
תחליב|Lotion
קונסילר|Concealer
מייק אפ;מייקאפ|Foundation
מאט|Matte
סטיק|Stick
יבואן רשמי|Official importer
יבואן|Importer
גומי|Rubber
סוכריות גומי|Gummies
ניקוי|Cleaning
גוון|Shade
עיניים|Eyes
מסקרה|Mascara
גבות|Eyebrows
נוזלי|Liquid
בד|Fabric
אשפה|Trash
שטיח|Rug
סיליקון|Silicone
תרסיס|Spray
גלוס|Gloss
מעוצב;מעוצבת|Decorative
סכין|Knife
מסיר|Remover
עלים;עלי|Leaves
לתינוק|For babies
תחתון|Underwear
דגם|Model
טואלט|Toilet
שולחן|Table
חשמלי;חשמלית|Electric
גילוח|Shaving
לבבות|Hearts
קרטין|Keratin
יחיד;בודד|Single
צבעוני|Colorful
רגיל|Regular
אחסון|Storage
פודרה|Face powder
הגנה|Protection
לבנדר|Lavender
אלומיניום;אלומניום|Aluminum
מגן|Protector
קרמי|Creamy
אסלה|Toilet
ספוג|Sponge
מכשיר|Device
גרבי;גרביי|Socks
מסכת|Mask
רצפות|Floors
כף|Spoon
תאים|Compartments
כבל|Cable
איפור|Makeup
מוצצים|Pacifiers
קערת;קערה;קערית|Bowl
מבשם|Freshener
סיר|Pot
בלונים|Balloons
בוקר|Morning
שואב|Vacuum
לכביסה|For laundry
קלמר|Pencil case
לאשה;לאישה|For women
לגבר|For men
בוקסר|Boxer shorts
עדין|Gentle
יד|Hand
מקל|Stick
פרח|Flower
לפנים|For the face
מרקיה|Soup bowl
מכונת|Machine
תבניות|Molds
קומקום|Kettle
ידית|Handle
מלמין|Melamine
חולצה|Shirt
עדשות|Lenses
ניילון|Nylon
מועשר|Enriched
רצועות|Strips
פנינה|Pearl
חימום|Heating
לחתול|For cats
לכלב|For dogs
מתכת|Metal
זוגי|Double
מגבוני|Wipes
בסיס|Base
צווארון|Collar
מאפה|Pastry
שלב|Stage
ספריי;ספרי|Spray
מספר|Number
אייליינר|Eyeliner
כותנה|Cotton
אפור|Gray
מודפס|Printed
איכותית;איכותי|Quality
מגב|Squeegee
מוצק|Solid
פחם|Charcoal
מתקפל|Folding
מזלג|Fork
אצבעות|Fingers
בובת|Doll
ניטריל|Nitrile
פלטת|Palette
תוחם|Liner
מרסס|Sprayer
עבה|Thick
חד פעמי;חד פעמיות|Disposable
לחים|Wet
שרשרת|Chain
כיסא|Chair
נעליים|Shoes
כובע|Hat
שתייה|Drinking
פלסטר|Bandage
מטען|Charger
בושם|Perfume
מוצץ|Pacifier
סוללות|Batteries
חד קרן|Unicorn
צמר גפן|Cotton wool
צמרונים|Cotton swabs
אדפ|Eau de parfum
אדט|Eau de toilette
דאו|Deodorant
גולד|Gold
בלו|Blue
פרו|Pro
דאודורנט|Deodorant
דאב|Dove
אולוויז|Always
קראנץ׳;קראנץ;קראנצ׳|Crunch
ניוואה|Nivea
אדידס|Adidas
פלמוליב|Palmolive
שף|Chef
מנטוס|Mentos
מולר|Müller
יופלה|Yoplait
מילקה|Milka
מטרנה|Materna
פנטן|Pantene
לנור|Lenor
אסותא|Assuta
פיטנס|Fitness
אלוורה|Aloe vera
ארגן|Argan
פרוטאין|Protein
פיור|Pure
ספורט|Sport
נטורל|Natural
גרין|Green
יוניסקס|Unisex
טיבוןויל|Tivon Veal
רמילוי|Rami Levy
פלוס|Plus
מקס|Max
ברילה|Barilla
טפרברג|Teperberg
פנינה רוזנבלום|Pnina Rosenblum
מכבי|Maccabi
ריגלי|Wrigley
מטרנה|Materna
פפסיקו|PepsiCo
מונדלז;מונדלייז|Mondelez
אלפרו|Alpro
פאפאיה|Papaya
נספרסו|Nespresso
כריות נוגט|Nougat-filled cereal pillows
עסיס|Assis
פתי בר|Petit Beurre
מאפיות|Bakeries
אחזקות|Holdings
מפעלי|Factories
תעשיות|Industries
צרפת|France
הולנד|Netherlands
איטליה|Italy
ספרד|Spain
ארה״ב|USA
שוקולד מריר מעולה|Premium dark chocolate
ארגנטינה|Argentina
סין|China
בריטניה|Britain
מארז זוגי|Twin pack
ללא תוספת סוכר|No added sugar
כשר לפסח;כשל״פ|Kosher for Passover
מוגז|Carbonated
מילוי חוזר|Refill
`);

// Match the full phrase first. Similar dietary labels are not interchangeable.
labels(`
אננס מיובש ללא סוכר|Sugar-free dried pineapple
מנגו מיובש ללא סוכר|Sugar-free dried mango
אננס מיובש ללא תוספת סוכר|Dried pineapple with no added sugar
מנגו מיובש ללא תוספת סוכר|Dried mango with no added sugar
אננס מיובש בהקפאה|Freeze-dried pineapple
מנגו מיובש בהקפאה|Freeze-dried mango
בננה מיובש בהקפאה;בננה מיובשת בהקפאה|Freeze-dried banana
פיטאיה מיובש בהקפאה;פיטאיה מיובשת בהקפאה|Freeze-dried dragon fruit
אננס מיובש|Dried pineapple
מנגו מיובש|Dried mango
תפוח עץ מיובש|Dried apple
משמש מיובש|Dried apricot
מיובש בהקפאה;מיובשת בהקפאה;מיובשים בהקפאה;מיובשות בהקפאה|Freeze-dried
מיובש;מיובשת;מיובשים;מיובשות|Dried
ומסוכר;ומסוכרת;ומסוכרים;ומסוכרות|and candied
פפאיה|Papaya
ממרח עגבניות מיובשות|Dried tomato spread
עגבניות מיובשות|Dried tomatoes
פטריות שטאקי מיובשות;פטריות שיטאקי מיובשות|Dried shiitake mushrooms
שמן חמניות|Sunflower oil
בשמן חמניות|in sunflower oil
גרעיני חמניות|Sunflower seeds
סרדינים בשמן חמניות|Sardines in sunflower oil
פטרוזיליה קצוצה|Chopped parsley
פטרוזיליה|Parsley
כוסברה קצוצה|Chopped cilantro
כוסברה|Cilantro
בטטה;בטטות|Sweet potato
ציפס בטטה|Sweet potato fries
רביולי בטטה|Sweet potato ravioli
רביולי|Ravioli
כרוב כבוש|Sauerkraut
מלפפונים בחומץ|Cucumbers pickled in vinegar
מלפפונים במי מלח|Cucumbers pickled in brine
בחומץ|in vinegar
במי מלח|in brine
ברוטב עגבניות|in tomato sauce
ברוטב|in sauce
פולי קפה|Coffee beans
פולי סויה|Soybeans
פולי קקאו|Cocoa beans
שבבי שוקולד|Chocolate chips
חלב עמיד הומוגני|Homogenized UHT milk
הומוגני|Homogenized
מהגולן|From the Golan
רימילק|Remilk
טרה|Tara
בד״צ|Badatz
כד|Jug
חלב תנובה עמיד|Tnuva UHT milk
שוקו תנובה עמיד|Tnuva UHT chocolate milk
איטריות;איטריות נודלס|Noodles
איטריות ביצים;אטריות ביצים|Egg noodles
איטריות ביצים דקות;אטריות ביצים דקות|Thin egg noodles
איטריות ביצים דקיקות;אטריות ביצים דקיקות|Extra-thin egg noodles
איטריות ביצים רחבות;אטריות ביצים רחבות|Wide egg noodles
איטריות ביצים רצועות;אטריות ביצים רצועות|Egg noodle strips
איטריות ביצים מס;אטריות ביצים מס|Egg noodles No
איטריות ביצים פטוציני;אטריות ביצים פטוציני|Egg fettuccine noodles
איטריות ביצים פפרדלה;אטריות ביצים פפרדלה|Egg pappardelle noodles
איטריות חיטה;אטריות חיטה|Wheat noodles
איטריות דקות;אטריות דקות|Thin noodles
איטריות בינוניות;אטריות בינוניות|Medium noodles
להכנה מהירה|Quick-cooking
טורטייה;טורטיה|Tortilla
מקמח חיטה|with wheat flour
מקמח חומוס|with chickpea flour
מקמח עדשים|with lentil flour
מקמח כוסמין|with spelt flour
מקמח כוסמת|with buckwheat flour
מקלוני ירקות|Vegetable sticks
בייגלה מקלות מלוחים|Salted pretzel sticks
בייגלה מקלות|Pretzel sticks
מקלות|Sticks
מקלוני אוזניים;מקלוני אוזנים|Cotton swabs
פלסטרים עמידים במים|Water-resistant bandages
עמיד במים;עמידה במים;עמידים במים;עמידות במים|Water-resistant
מטהר אוויר;מטהר אויר|Air freshener
טבליות למדיח;טבליות למדיח כלים|Dishwasher tablets
מלח למדיח;מלח למדיח כלים|Dishwasher salt
למדיח;למדיח כלים|For dishwashers
טבליות|Tablets
אקונומיקה|Bleach
מטאטא|Broom
רדיד אלומיניום;רדיד אלומניום|Aluminum foil
קופסאות אחסון|Storage containers
מפת שולחן|Tablecloth
קופסאות|Boxes
מחבת|Frying pan
מכסה|Lid
סכיני גילוח|Razor blades
קצף גילוח|Shaving foam
ערכת גילוח|Shaving kit
כמוסות|Capsules
פמפרס|Pampers
פיירי|Fairy
קלרו|Claro
יבוא מקביל;ייבוא מקביל|Parallel import
עשירייה;עשיריה|Pack of ten
קינדר|Kinder
קנור|Knorr
פיניש|Finish
רקסונה|Rexona
פריסקיז|Friskies
מילקי|Milky
`);

// Match multiword expressions before individual words. In particular, pastry
// wrappers, coffee filters and kitchen lighters also appear in the assortment.
labels(`
טבק לגלגול נקסט פיין|Next Fine rolling tobacco
טבק לגלגול מרלבורו גולד|Marlboro Gold rolling tobacco
טבק לגלגול מרלבורו רד|Marlboro Red rolling tobacco
טבק לגלגול|Rolling tobacco
טבק|Tobacco
חפיסת סיגריות|Pack of cigarettes
סיגריה אלקטרונית|E-cigarette
תחליף לסיגריה;תחליף לסיגריות|Cigarette substitute
סיגריה|Cigarette
סיגריות|Cigarettes
סיגר פרינסיפס|Principes cigar
עלי סיגר מרוקאים|Moroccan pastry sheets
עלי סיגר|Pastry sheets
סיגר במילוי בשר|Meat-filled pastry roll
סיגרים בשר;סיגרים במילוי בשר|Meat-filled pastry rolls
סיגרים תפו"א;סיגרים במילוי תפו"א|Potato-filled pastry rolls
נייר גילגול;נייר גלגול;נייר לגלגול;ניר לגלגול|Rolling paper
ניר קצר לגלגול|Short rolling paper
נייר קונוס לגלגול|Rolling paper cone
קונוסים לגלגול|Rolling cones
פילטר לסיגריות|Cigarette filters
קפה פילטר|Filter coffee
פילטר|Filter
מצת לסיגריה;מצית לסיגריות|Cigarette lighter
מצת קליפר;מצית קליפר|Clipper lighter
מצת למטבח;מצית למטבח;מצת כיריים|Kitchen lighter
מצת גז לכיריים|Gas stove lighter
מצת;מצית|Lighter
מצתים;מציתים|Lighters
מאפרה|Ashtray
מאפרת זכוכית|Glass ashtray
פאקט;פקט|Carton
קרטון;בקרטון|Carton
חפיסה|Pack
קפסולה|Capsule
קצר|Short
מרלבורו;מלברו|Marlboro
מרלבורו פיוזן|Marlboro Fusion
מרלבורו דאבל פיוזן|Marlboro Double Fusion
מרלבורו רד|Marlboro Red
מרלבורו סאמר ספלאש|Marlboro Summer Splash
מרלבורו פלייבור מיקס|Marlboro Flavor Mix
מרלבורו פיין טאץ|Marlboro Fine Touch
מרלבורו גולד טאץ|Marlboro Gold Touch
נקסט פיין|Next Fine
נקסט פיין אדג|Next Fine Edge
נקסט אדג|Next Edge
נקסט אוריגינל;נקסט אורגינל|Next Original
נקסט לילך|Next Lilac
פרלמנט|Parliament
פרלמנט נייט|Parliament Night
פרלמנט סוהו|Parliament Soho
פרלמנט סילבר|Parliament Silver
וינסטון;ווינסטון|Winston
וינסטון אקווה;ווינסטון אקווה|Winston Aqua
וינסטון קוד;ווינסטון קוד|Winston Code
וינסטון קומפקט;ווינסטון קומפקט|Winston Compact
כאמל|Camel
פאלמאל;פאל מאל|Pall Mall
סופר סלימס|Super Slims
טיים רד|Time Red
ווג כחול|Vogue Blue
ווג לילך|Vogue Lilac
ווג מנטה|Vogue Mint
אל אם בלו|L&M Blue
אל אם רד|L&M Red
אל די|LD
קנט ארוך|Kent Long
קנט קצר|Kent Short
דבק ריסים|Eyelash glue
ארדל דבק ריסים כהה|Ardell dark eyelash glue
דבק מגע שפורפרת;דבק מגע שפופרת|Contact adhesive tube
דבק מגע|Contact adhesive
דבק סטיק|Glue stick
דבק דו צדדי;סרט דבק דו צדדי|Double-sided tape
דבק פלסטי|White glue
דבק 3 שניות|Instant glue (3 seconds)
רולר נייר דבק לניקוי|Adhesive cleaning roller
רולר דבק|Adhesive roller
סרט דבק נגד החלקה|Anti-slip tape
נייר דבק;סרט דבק|Adhesive tape
דבק|Glue
מדבקות|Stickers
דנטלייף חתול|Dentalife for cats
דנטלייף|Dentalife
מזון לח לחתול|Wet cat food
מזון לח לכלב|Wet dog food
מזון לכלבים;מזון לכלב|Dog food
מזון לחתולים;מזון לחתול|Cat food
חטיף לכלב;חטיף לכלבים|Dog treat
חטיף לחתול;חטיף לחתולים|Cat treat
חטיף בונזו|Bonzo treat
בונזו|Bonzo
פנסי פיסט;פנסיפיסט|Fancy Feast
ויסקס;ויסקאס|Whiskas
פיין קט|Fine Cat
פיין דוג|Fine Dog
פאוץ|Pouch
לחתלתול|For kittens
ברווז|Duck
מקלות ברווז|Duck sticks
מקלות בקר|Beef sticks
מקלות טלה|Lamb sticks
נר נשמה בכוס זכוכית|Memorial candle in a glass holder
נר נשמה בכוס|Memorial candle in a cup
נר נשמה בפחית|Memorial candle in a tin
נר נשמה שבועי|Seven-day memorial candle
נר נשמה|Memorial candle
נרות נשמה|Memorial candles
נרות שבת|Shabbat candles
נרות חנוכה|Hanukkah candles
נרות הבדלה|Havdalah candles
חנוכיה;חנוכייה|Hanukkah menorah
חנוכיה מעוצבת;חנוכייה מעוצבת|Decorative Hanukkah menorah
שעות|hours
ימים|days
קשיות|Straws
מרקיות|Soup bowls
דקנטר יין זכוכית|Glass wine decanter
בקבוק לחיץ לשמן|Oil squeeze bottle
מסחטה למיץ|Juicer
מעמד לעוגה והגשה|Cake and serving stand
מעמד לעוגה|Cake stand
מים מזוקקים|Distilled water
סחלב פלנופסיס;סחלב פלנפוסיס|Phalaenopsis orchid
עיפרון גבות;עפרון גבות;עפרון לגבות|Eyebrow pencil
מסקרת גבות|Brow mascara
טוש גבות ועיניים|Brow and eye pen
ערכת צביעה לגבות;ערכת צבע לגבות|Eyebrow tint kit
מספריים לגבות|Eyebrow scissors
מגבונים להסרת איפור|Makeup remover wipes
שמן שפתיים|Lip oil
שמן לתלתלים|Curl oil
קרם ידיים|Hand cream
קברנה סוביניון|Cabernet Sauvignon
מוסקטו|Moscato
שרדונה|Chardonnay
סוביניון בלאן|Sauvignon Blanc
רזרב|Reserve
`);

const cityOverrides={
  'תל אביב -יפו':'Tel Aviv-Yafo','תל אביב יפו':'Tel Aviv-Yafo','תל אביב':'Tel Aviv',
  'באר שבע':'Beersheba','נהרייה':'Nahariya','נהריה':'Nahariya','אילת':'Eilat','בן עמי':'Ben Ami',
  'הרצלייה':'Herzliya','הרצליה':'Herzliya','פתח תקווה':'Petah Tikva','פתח תקוה':'Petah Tikva',
  'ראשון לציון':'Rishon LeZion','עכו':'Acre','צפת':'Safed','טבריה':'Tiberias','נצרת':'Nazareth',
  'כפר סבא':'Kfar Saba','קריית שמונה':'Kiryat Shmona','רעננה':"Ra'anana",'כרמיאל':'Karmiel',
  'אשקלון':'Ashkelon','חיפה':'Haifa','שדרות':'Sderot','גן יבנה':'Gan Yavne','ירושלים':'Jerusalem',
  'זוהר':'Zohar','צוחר':'Tzohar','נתיב העשרה':'Netiv HaAsara','גן הדרום':'Gan HaDarom',
  'רמת טראמפ':'Ramat Trump','נאות חובב':'Neot Hovav','מגדל תפן':'Migdal Tefen','תרבין א-צאנע (יישוב)':'Tarabin al-Sana (locality)',
};
const cityEn=new Map(Object.entries({...localityNamesEn,...cityOverrides}).map(([k,v])=>[fold(k),v]));
const englishCities=new Map();
function addCityAlias(alias,he) {
  const key=enKey(alias),old=englishCities.get(key);
  if(!englishCities.has(key))englishCities.set(key,he);
  else if(old!==he)englishCities.set(key,null);
}
for(const [he,en] of Object.entries(localityNamesEn)){
  addCityAlias(en,he);
  addCityAlias(cityEn.get(fold(he)),he);
}
for(const [he,en] of Object.entries(cityOverrides))if(!englishCities.has(enKey(en)))addCityAlias(en,he);
for(const [alias,he] of Object.entries({
  'Zohar':'זוהר','Tzohar':'צוחר','Tel Aviv':'תל אביב -יפו','Tel Aviv Jaffa':'תל אביב -יפו','Tel Aviv Yafo':'תל אביב -יפו','Jaffa':'תל אביב -יפו',
  'Nahariya':'נהרייה','Naharia':'נהרייה','Natanya':'נתניה','Natanya Israel':'נתניה','Ben Ami':'בן עמי',
  'Beer Sheva':'באר שבע','Beer Sheba':'באר שבע','Eilat':'אילת','Netiv HaAsarah':'נתיב העשרה','Nativ HaAsara':'נתיב העשרה',
  'Petach Tikva':'פתח תקווה','Modiin':'מודיעין-מכבים-רעות','Akko':'עכו','Tzfat':'צפת','Hertzliya':'הרצלייה',
}))englishCities.set(enKey(alias),he);
export const hebrewCity=value=>/[a-z]/i.test(value)?(englishCities.get(enKey(value))||value):value;
export const displayCity=value=>cityEn.get(fold(value))||displayName(value);

const letters={א:'a',ב:'b',ג:'g',ד:'d',ה:'h',ו:'v',ז:'z',ח:'kh',ט:'t',י:'i',כ:'k',ך:'kh',ל:'l',מ:'m',ם:'m',נ:'n',ן:'n',ס:'s',ע:'a',פ:'p',ף:'f',צ:'tz',ץ:'tz',ק:'k',ר:'r',ש:'sh',ת:'t'};
function transliterate(word) {
  const latin=Array.from(word,ch=>letters[ch]??ch).join('');
  return latin.charAt(0).toUpperCase()+latin.slice(1);
}
const chunks=s=>String(s).match(/[א-ת]+(?:[״׳"`'][א-ת]+)*|[A-Za-zÀ-ÿ]+|[\d]+(?:[.,][\d]+)*|[^\s]/gu)||[];
const streetAliases={
  'המלך ג׳ורג׳':'King George','המלך ג׳ורג':'King George','שדרות רוטשילד':'Rothschild Boulevard',
  'צ׳לנוב':'Chelnov','שינקין':'Sheinkin','אחד העם':'Ahad HaAm','דרך מנחם בגין':'Menachem Begin Road',
  'מנחם בגין':'Menachem Begin','הנשיא':'HaNasi','שביל הרקפות':'Shvil HaRakafot','הגפן':'HaGefen',
  'החשמונאים':'HaHashmonaim','הארבעה':'HaArbaa','המסגר':'HaMasger','השלום':'HaShalom','יצחק שדה':'Yitzhak Sadeh',
  'אליעזר קפלן':'Eliezer Kaplan','קפלן אליעזר':'Kaplan Eliezer','קרליבך':'Carlebach','לינקולן':'Lincoln',
  'דובנוב':'Dubnov','הרכבת':'HaRakevet','דוד המלך':'King David','הרברט סמואל':'Herbert Samuel',
  'יפו':'Jaffa','יפת':'Yefet','דרך יפו':'Jaffa Road','שדרות הנשיא':'HaNasi Boulevard',
  'שדרות ירושלים':'Jerusalem Boulevard','שרונה':'Sarona','נווה צדק':'Neve Tzedek','רמת אביב':'Ramat Aviv',
  'מונטיפיורי':'Montefiore','כרם התימנים':'Kerem HaTeimanim','יפו העתיקה':'Old Jaffa',
  'ז׳בוטינסקי':'Jabotinsky','זאב ז׳בוטינסקי':'Zeev Jabotinsky','ההגנה':'HaHagana','סוקולוב':'Sokolov',
  'טרומפלדור':'Trumpeldor','רש״י':'Rashi','יהודה הלוי':'Yehuda HaLevi','ששת הימים':'Sheshet HaYamim',
  'הגליל':'HaGalil','צה״ל':'Tzahal','הרב קוק':'HaRav Kook','קרן קיימת לישראל':'Keren Kayemet LeIsrael',
  'הפלמ״ח':'HaPalmach','כצנלסון':'Katznelson','רמב״ם':'Rambam','ההסתדרות':'HaHistadrut',
  'רבי עקיבא':'Rabbi Akiva','בר כוכבא':'Bar Kochba','שלמה המלך':'King Solomon','הבנים':'HaBanim',
  'אוסישקין':'Ussishkin','יפה נוף':'Yefe Nof','אברבנאל':'Abarbanel','הרב עוזיאל':'HaRav Uziel',
  'בורוכוב':'Borochov','נורדאו':'Nordau','פינסקר':'Pinsker','טשרניחובסקי':'Tchernichovsky',
  'הגולן':'HaGolan','אצ״ל':'Etzel','הציונות':'HaZionut','בלפור':'Balfour','הנביאים':'HaNeviim',
};
labels(Object.entries(streetAliases).map(([he,en])=>he+'|'+en).join('\n'),{search:false});
const nameCache=new Map();
const hebrewLettersOnly=/^[א-ת]+$/;
// Walk only actual phrase prefixes. Large catalog searches and street lists share the same dictionary.
const phrases=new Map();
const phraseLabel=Symbol('label');
for(const [phrase,label] of [...cityEn,...words]){
  let node=phrases;
  for(const key of chunks(phrase).map(fold).filter(Boolean)){
    if(!node.has(key))node.set(key,new Map());
    node=node.get(key);
  }
  node.set(phraseLabel,label);
}
function convert(value) {
  const raw=String(value??'');
  if(!hebrew.test(raw))return raw;
  const clean=fold(raw);
  const exact=words.get(clean)||cityEn.get(clean);
  if(exact)return exact;
  const parts=chunks(raw.replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u200e\u200f]/gu,''));
  const keys=parts.map(fold);
  const printable=[];
  for(let i=0;i<parts.length;){
    if(!hebrew.test(parts[i])){printable.push(parts[i++]);continue;}
    let node=phrases,end=i,label='';
    for(let j=i;j<parts.length && (node=node.get(keys[j]));j++){
      if(node.has(phraseLabel)){label=node.get(phraseLabel);end=j+1;}
    }
    if(label){printable.push(label);i=end;continue;}
    const term=keys[i];
    printable.push(hebrewLettersOnly.test(term)?transliterate(term):parts[i].replace(/[א-ת]+/g,transliterate));
    i++;
  }
  return printable.join(' ').replace(/\s+([%,.):;\]])/g,'$1').replace(/([(\[])\s+/g,'$1').replace(/(\d) \/ (\d)/g,'$1/$2').trim();
}
// Whole titles avoid interpreting pet pate as cheese, or a drink as an ice pop.
// Keep truncated units unspecified and do not apply these labels to similar names.
const exactTitles=new Map([
  ["12 ביצי משק טריות L לסר","Leser fresh farm eggs (L), 12 pack"],
  ["12 ביצי משק טריות M לסר","Leser fresh farm eggs (M), 12 pack"],
  ["החלב החדש 3% 750מ רימילק","Remilk The New Milk 3%"],
  ["שימורי סלמון ברוטב צ׳ילי וליים 200 גרם","Canned salmon in chili and lime sauce 200 g"],
  ["שוקולד בלגי מריר 85% 100 גרם","Belgian dark chocolate 85% 100 g"],
  ["מן ופלים בטעם שוקולד, מארז 10 יחידות 210 גרם","Man chocolate flavored wafers, 10 pack 210 g"],
  ["מיה שקדים טחונים 250 גרם","Maya ground almonds 250 g"],
  ["פרימור מיץ תפוחים צלול 1 ליטר","Primor clear apple juice 1 L"],
  ["סנט מוריץ מטליות לחות לרצפה 10 יחידות","St. Moritz wet floor wipes 10 pack"],
  ["תנובה חלב מפוסטר על 3% שומן בכד 2 ליטר","Tnuva ultra-pasteurized milk 3% fat, 2 L jug"],
  ["אוניברסל מטליות ניקוי רב שימושיות","Universal multipurpose cleaning cloths"],
  ["זוגלובק קבב זהב 400 גרם","Zoglowek Gold kebab 400 g"],
  ["דוריטוס בטעם טבעי 55 גרם","Doritos original 55 g"],
  ["ברילי לחם פרוס EXTRA ללא גלוטן עם ויטמינים ומינרלים 500 גרם","Barili EXTRA gluten-free sliced bread with vitamins and minerals 500 g"],
  ["דורות מגשית תערובת תיבול 160 גרם","Dorot seasoning blend tray 160 g"],
  ["סנו פוליויקס נוזל לניקוי פרקט בתוספת שמן ארגן 2 ליטר","Sano Poliwix parquet cleaner with argan oil 2 L"],
  ["סנו פוליויקס נוזל לניקוי פרקט בניחוח מלון חלומי 2 ליטר","Sano Poliwix parquet cleaner, Dream Hotel scent 2 L"],
  ["פרימור משקה לימונים ונענע 1 ליטר","Primor lemon and mint drink 1 L"],
  ["יין לבן הרי גליל 750 מ״ל","Galil Mountain white wine 750 ml"],
  ["סנסודיין שיקום, זוג מברשות שיניים","Sensodyne Repair toothbrushes 2 pack"],
  ["פרפיום תרסיס מבשם בדים בניחוח ספא 750 מ״ל","Perfume fabric spray, Spa scent 750 ml"],
  ["טעמן שמן חמניות אקסטרה מועשר בוויטמין E, 1 ליטר","Taaman Extra sunflower oil enriched with vitamin E 1 L"],
  ["שדות בעמק נבטים סיניים","Sdot BaEmek Chinese bean sprouts"],
  ["זיתים שחורים יבשים בסגנון טאסוס 400 גרם","Thassos style dried black olives 400 g"],
  ["סוגת גריסי שיבולת שועל 500 גרם","Sugat oat groats 500 g"],
  ["תמר מג׳הול 1 ק״ג","Medjool dates 1 kg"],
  ["מים מיסלריים לעור יבש ורגיש","Micellar water for dry and sensitive skin"],
  ["הפי נוזל לשטיפת פרקט 1.25 ליטר","Happy parquet floor cleaner 1.25 L"],
  ["תפוצ׳יפס קידס גלקסיה 40 גרם","Tapuchips Kids Galaxy 40 g"],
  ["מקלות ממתק בצורת ספגטי 220 גרם","Spaghetti candy sticks 220 g"],
  ["קליק ביסקוויט לבן בשקית 65 גרם","Klik white biscuit bag 65 g"],
  ["פינוק שמפו בתוספת שמן זית 700 מ״ל","Pinuk olive oil shampoo 700 ml"],
  ["ברבי מרשמלו לבבות ורוד ולבן בטעם תות שדה 150 גרם","Barbie pink and white strawberry marshmallow hearts 150 g"],
  ["בונבוניירה קרימי 184 גרם","Creamy boxed chocolates 184 g"],
  ["אריאל ג׳ל קולור 2.79 ליטר","Ariel Color laundry gel 2.79 L"],
  ["קולגייט פרימייר קלין רביעיית מברשות שיניים","Colgate Premier Clean toothbrushes 4 pack"],
  ["סיף ג׳ל ניקוי בתוספת אקונומיקה בניחוח רענן 1.25 ליטר","Cif cleaning gel with bleach, fresh scent 1.25 L"],
  ["מוגו מוגו משקה בטעם מנגו עם חתיכות 320 מ״ל","Mogu Mogu mango drink with pieces 320 ml"],
  ["נקטר דובדבן חמוץ 1 ליטר","Sour cherry nectar 1 L"],
  ["לחמניות המבורגר, 4 יחידות, 330 גרם","Hamburger buns, 4 pack, 330 g"],
  ["טאטו ליינר ג׳ל חום","Tattoo Liner brown gel eyeliner"],
  ["צבע שיער וולה סופט קולור, גוון 4/0","Wella Soft Color hair dye, shade 4/0"],
  ["שוקולדים אייסקונפקט כריסמס 500 גרם","Eiskonfekt Christmas chocolates 500 g"],
  ["סוכריות על מקל בטעם תות, 100 יחידות","Strawberry lollipops, 100 count"],
  ["פילה הרינג מומלח בשמן עם בצל, מצונן, 290 גרם","Chilled salted herring fillet in oil with onion 290 g"],
  ["פרוט צ׳יפס תפוח ירוק 60 גרם","Fruit chips, green apple 60 g"],
  ["פרוט צ׳יפס תפוח וקינמון 60 גרם","Fruit chips, apple and cinnamon 60 g"],
  ["סנפרוסט אנטיפסטי, פרוסות ירקות חרוכים מוקפאים 600 גרם","Sunfrost antipasti, frozen charred vegetable slices 600 g"],
  ["זוג ראשי דג נקיים","Two cleaned fish heads"],
  ["ברילי לחם כפרי EXTRA מקמח טף ללא גלוטן 500 גרם","Barili EXTRA gluten-free rustic teff bread 500 g"],
  ["זוגלובק פסטרמה חרמון כפרית בדבש מחפוד 400 גרם","Zoglovek Hermon country-style honey pastrami, Mahfoud 400 g"],
  ["לה פסטה ניוקי תפוחי אדמה 500 גרם","La Pasta potato gnocchi 500 g"],
  ["מרינה נבטי אלפלפא","Marina alfalfa sprouts"],
  ["נר נשמה בפח ל־24 שעות","24-hour memorial candle in a tin"],
  ["גביעי קינוח שקופים ר. שמאי, 12 יחידות","R. Shamai clear dessert cups, 12 pack"],
  ["אבקת כביסה אסותא 1.25 ק״ג","Assuta laundry powder 1.25 kg"],
  ["מיה חמוציות חתוכות 250 גרם","Maya chopped cranberries 250 g"],
  ["זיתים מגולענים ממולאים בשום בצנצנת זכוכית 500 גרם","Pitted garlic-stuffed olives in a glass jar 500 g"],
  ["סרקל מרכך 750 מ״ל","SarKal hair conditioner 750 ml"],
  ["רוטב רימונים מרוכז 350 גרם","Concentrated pomegranate sauce 350 g"],
  ["שוופס ראשן בפחית 250 מ״ל","Schweppes Russian, 250 ml can"],
  ["פראוד חטיף חלבון בטעם שוקולד לבן וקוקוס 50 גרם","Proud white chocolate and coconut protein bar 50 g"],
  ["כרמית קוביס קוביות אפיפית במילוי בוטנים בציפוי שוקולד חלב 200 גרם","Carmit Cubis peanut-filled wafer cubes with milk chocolate 200 g"],
  ["רידיפיין REDEFINE סרום קרטין לשיער צבוע 125 מ״ל","REDEFINE keratin serum for colored hair 125 ml"],
  ["סוגת קינואה מיקס 500 גרם","Sugat quinoa mix 500 g"],
  ["משקה שוקו טרה 1 ליטר","Tara chocolate milk 1 L"],
  ["מתאם קיר Type C עם כבל טעינה","Type C wall adapter with charging cable"],
  ["גלגל ים LOL 50 ס״מ","LOL swim ring 50 cm"],
  ["ליידי ספיד סטיק זירו ורד, זוג סטיקים 2 × 40 גרם","Lady Speed Stick Zero Rose, 2 x 40 g"],
  ["פרוט ווטר בטעם מלון ונענע 1.5 ליטר","Fruit Water melon and mint 1.5 L"],
  ["נר כסף מספר 3 עם כתר","Silver number 3 candle with crown"],
  ["פסטה רג׳יה בוקטיני מספר 15, 500 גרם","Reggia bucatini pasta No. 15, 500 g"],
  ["פסטה רג׳יה חונקי כמרים מספר 58, 500 גרם","Reggia strozzapreti pasta No. 58, 500 g"],
  ["סט 8 טושים עבים זוהרים","Set of 8 thick fluorescent markers"],
  ["רקסונה מן דאודורנט ספריי 150 מ״ל","Rexona Men deodorant spray 150 ml"],
  ["אגוז ברזיל 200גר בקו","Brazil nuts 200 g"],
  ["אורז ריזוטו עגול 1ק'","Round risotto rice"],
  ["ביסקוויט לכלבים בטעם ברווז 500 גרם","Duck-flavored dog biscuits 500 g"],
  ["במבה מאנצ' בצל מקורמל 45*60גרם","Bamba Munch caramelized onion 45 x 60 g"],
  ["ג'ל עוצמתי לניקוי סק","Heavy-duty cleaning gel"],
  ["דטול מגבונים לניקוי","Dettol cleaning wipes"],
  ["חול לחתול בריח לבנדר 5 ליטר. מתגבש","Lavender-scented clumping cat litter 5 L"],
  ["חול לחתול בריח סבון מרסיליה מתגבש 5 ליטר","Marseille soap-scented clumping cat litter 5 L"],
  ["חטיף לחתול בטעם ברווז","Duck-flavored cat treats"],
  ["חימר לעיצוב שיער 150","Hair styling clay"],
  ["חמישיית מאפין דבש גידרון","Gidron honey muffins, pack of 5"],
  ["חסה גמביט (ק)","Gambit lettuce"],
  ["חסה ליטל ג'אם)ק(","Little Gem lettuce"],
  ["יופלה בטעם קיווי 3% שומן","Yoplait kiwi yogurt 3% fat"],
  ["יין עונות סובניון בלאן 750 מ\"ל","Onot Sauvignon Blanc 750 ml"],
  ["לחם מחמצת","Sourdough bread"],
  ["מגבוני הסרת איפור לעור רגיש 3*30יח","Makeup remover wipes for sensitive skin, 3 x 30"],
  ["מוגו מוגו ארטיק ענבי","Mogu Mogu grape drink"],
  ["מסיכה לשיער עם חומצה","Hair mask with acid"],
  ["מרק חרירה ארומה 400 גר`קפוא זן","Aroma frozen harira soup 400 g"],
  ["מרק עגבניות ארומה 400 גר`קפוא זן","Aroma frozen tomato soup 400 g"],
  ["סבון ידיים נטורלס חלב ודבש","Naturals milk and honey hand soap"],
  ["סוללות GP אלקליין רב","GP alkaline batteries"],
  ["סנדוויץ חטיפי ברווז 80 גרם","Duck sandwich dog treats 80 g"],
  ["עוגה טעם של שוקולד 3","Chocolate-flavored cake"],
  ["פטה בטעם טונה 100 גרם","Tuna-flavored pet pâté 100 g"],
  ["פטה בטעם טונה וסלומון 100 גרם","Tuna and salmon pet pâté 100 g"],
  ["פטה בטעם סלמון 100 גרם","Salmon-flavored pet pâté 100 g"],
  ["פטה בטעם עוף 100 גרם","Chicken-flavored pet pâté 100 g"],
  ["פטה בטעם עוף וחמוציות 100 גרם","Chicken and cranberry pet pâté 100 g"],
  ["פרוסות גבינה לייט 9% לכריכים וטוסטים 150 גרם","Light cheese slices for sandwiches and toast 9% fat 150 g"],
  ["צלחות אבן 7.5\" (8 יח","Stone design plates 7.5 inches, pack of 8"],
  ["צלחות נייר 23סמ עגול","Round paper plates 23 cm"],
  ["שוקולד ציפס מריר כשל","Dark chocolate chips"],
  ["שוקולד תבור 60% ללא סוכר 100ג","Tavor sugar-free chocolate 60% cocoa 100 g"],
  ["שימורים לחתול בטעם סלמון 415 גרם","Salmon-flavored canned cat food 415 g"],
  ["שימורים לחתול בטעם עוף 415 גרם","Chicken-flavored canned cat food 415 g"],
  ["אוכמניות 125 גרם","Blueberries 125 g"],
  ["אפונת שלג","Snow peas"],
  ["בלנדר עוצמתי כוס זכוכית 1.5 ליטר 1000W - שחור ENSO אנסו","ENSO black blender with 1.5 L glass jug, 1000 W"],
  ["גרנייה מסכת טישו ויטמין סי","Garnier vitamin C sheet mask"],
  ["חציל על האש 300 גרם","Grilled eggplant 300 g"],
  ["כפפות לגברים - מיקס","Men's gloves, assorted"],
  ["למברוסקו אמיליאנו אדום 75","Emiliano red Lambrusco"],
  ["מארז 10 סרטי קישוט","Decorative ribbons, pack of 10"],
  ["מארז סרטי קישוט ופר","Decorative ribbon set"],
  ["נענע מהדרין א. אדמה","A. Adama Mehadrin mint"],
  ["סרט סאטן מודפס 2 ס\"מ","Printed satin ribbon 2 cm"],
  ["עלי בייבי 150 גר","Baby salad leaves 150 g"],
  ["ערמונים טריים יחידה","Fresh chestnuts, per unit"],
  ["פולי סויה 600 גר רמי","Rami soybeans 600 g"],
  ["ציפס בחיתוך קלאסי 2.5 קג","Classic cut fries 2.5 kg"],
  ["קוברה בקבוק מים חמים כיסוי צבעוני","Cobra hot water bottle with colorful cover"],
  ["שטיח כניסה ציורים 45","Patterned doormat"],
  ["שטיח סופיה 160*120 ד","Sofia rug 160 x 120"],
  ["תנור חימום אינפרא 4","Infrared heater"],
]);
export function displayName(value) {
  if(!value || !hebrew.test(value))return String(value??'');
  if(exactTitles.has(value))return exactTitles.get(value);
  if(nameCache.has(value))return nameCache.get(value);
  const label=convert(String(value).replace(/(^|\s)כ[-־ ]?(?=\d+(?:[.,]\d+)?\s*(?:גרם|ק"ג|ק״ג|מ"ל|מ״ל|ליטר)(?:\s|$))/gu,'$1approx. '));
  if(nameCache.size>18000)nameCache.clear();
  nameCache.set(value,label);
  return label;
}

const aliases={
  // Keep the phrase intact for the English index. Translating each word
  // separately would ask for bread buns instead of filled pastries.
  'pastry rolls':'pastry rolls',
  orange:'תפוז',oranges:'תפוז',apple:'תפוח',apples:'תפוח',lemon:'לימון',lemons:'לימון',
  banana:'בננה',bananas:'בננה',avocados:'אבוקדו',tomato:'עגבניה',tomatoes:'עגבניה',
  cucumber:'מלפפון',carrot:'גזר',onion:'בצל',pear:'אגס',potato:'תפוח אדמה',potatoes:'תפוחי אדמה',
  egg:'ביצה',eggs:'ביצים',soda:'סודה',yoghurt:'יוגורט',chickpea:'חומוס',strawberry:'תות',
  blueberry:'אוכמניות',raspberry:'פטל',cranberry:'חמוציות',
  'orange juice':'מיץ תפוזים','apple juice':'מיץ תפוחים','lemon juice':'מיץ לימון',
  'fresh oranges':'תפוז', 'fresh fruit':'פירות וירקות', orangesoda:'משקה תפוזים',
  'eggplant':'חציל', sesame:'שומשום','rami levi':'רמי לוי',ramilevy:'רמי לוי',
  'paper towels':'נייר סופג','dish soap':'נוזל כלים','dishwashing liquid':'נוזל כלים', liter:'ליטר',litre:'ליטר',
};
for(const [k,v] of Object.entries(aliases))sourceTerms.set(k,v);
// Use grade tokens so "large" cannot match the words in "extra large".
export function eggGradeWords(text){
  return text.replace(/\bextra large\b/g,'xl').replace(/\blarge\b/g,'l').replace(/\bmedium\b/g,'m');
}
export function sourceQuery(query){
  let raw=String(query??'').trim();
  // Keep the two different milk variants intact in multi-word and brand searches.
  if(/(?:^|\s)(?:milk|חלב)(?=\s|$)/i.test(raw)&&/(?:lactose|לקטוז)/i.test(raw)){
    raw=raw.replace(/\blactose[- ]+free\b/gi,'נטול לקטוז')
      .replace(/\b(?:low|reduced)[- ]+lactose\b/gi,'דל לקטוז')
      .replace(/(^|\s)של(?=\s)/g,'$1').replace(/(\d)\s*(?:אחוזים|אחוז|percent)(?=\s|$)/gi,'$1%')
      .replace(/\s+/g,' ').trim();
  }
  // The supplier indexes this egg brand as לסר. Leave unrelated names intact.
  const normalized=/(?:^|\s)(?:eggs?|ביצים|ביצי)(?=\s|$)/i.test(raw)
    ?raw.replace(/(^|\s)(?:leser|מ\.?\s*לסר)(?=\s|$)/gi,'$1לסר'):raw;
  if(!/[a-z]/i.test(normalized))return normalized;
  const clean=fold(normalized);
  if(sourceTerms.has(clean))return sourceTerms.get(clean);
  // A milk carton is קרטון. The generic carton alias refers to tobacco packs.
  const milk=/\bmilk\b/.test(clean);
  if(/(?:^| )(?:eggs?|ביצים|ביצי)(?: |$)/.test(clean)){
    return eggGradeWords(clean).split(' ').map(w=>/^(?:xl|l|m|s)$/.test(w)?w:sourceTerms.get(w)||w).join(' ');
  }
  return clean.split(' ').map(w=>milk&&w==='carton'?'קרטון':sourceTerms.get(w)||w).join(' ');
}
