const endpoint = '/api/saved-baskets';

export async function savedBasketRequest(path = '', method = 'GET', body) {
  const options = {method,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)};
  if (body !== undefined) {
    options.headers = {'Content-Type':'application/json'};
    options.body = JSON.stringify(body);
  }
  const response = await fetch(endpoint + path,options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error('Saved baskets request failed'),{status:response.status,code:data.error,retryIn:(Number(response.headers.get("Retry-After"))||60)*1000});
  return data;
}

export function connectSavedBaskets(panel,{
  ui,escapeHtml,isEnglish,getBasket,loadBasket,loginFailed,
  currentPage=()=>true,requests,initialIntent='',initialName='',preserveDraft,getDraft,restoreDraft,prepareLogin,preview=()=>[],summary,
  activeLabel=()=>'',returnFocus,view='saved',compareBasket,getActiveId=()=>null,onSavedChange,onSavedRemove,onSignOut,clearDevice,onList,beforeAction,returnToBasket
}) {
  const account = view === 'account';
  let state, editor = null, pending = null, busy = false, saveName = initialName;
  let intent=initialIntent, deferred=null, submission, filter='', switching='', duplicate=null, reviewed='';
  const sameItems=(a,b)=>!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,v])=>b[k]===v);
  let message = loginFailed ? ui('ההתחברות לא הושלמה. אפשר לנסות שוב.','Sign-in did not finish. Try again.') : '';
  let blocked = false;
  const full=()=>!getActiveId()&&Object.keys(getBasket()).length>0;
  const countItems=items=>summary?.(items)??String(Object.keys(items).length);
  const text = value => escapeHtml(value);
  const privacyLink = '<a href="' + ui('/privacy/','/en/privacy/') + '" target="_blank" rel="noopener noreferrer">' +
    ui('פרטיות, עיון ותיקון (חלון חדש)','Privacy, access and correction (new window)') + '</a>';
  const storageNotice = '<p class="saved-notice">' +
    ui('שיקשוק שומרת את הסל ופרטיו בחשבון ב־Cloudflare. הימנעו מפרטים אישיים.',
      'ChicShuk stores the basket and its details in your account on Cloudflare. Leave out personal information.') +
    ' ' + privacyLink + '</p>';
  const button = (action,label,id = '',{kind='secondary',disabled=false}={}) =>
    '<button type="button" class="' + kind + '" data-saved-action="' + action + '" data-saved-id="' + text(id) + '"' +
    (busy || disabled ? ' disabled' : '') + '>' + label + '</button>';
  const focusAction=(action,id='')=>{
    const control=[...panel.querySelectorAll('[data-saved-action]')]
      .find(c=>c.dataset.savedAction===action&&c.dataset.savedId===id&&!c.disabled);
    const details=control?.closest('details');
    if(details)details.open=true;
    control?.focus();
  };
  const confirmation = (id,label,destructive=false) => '<div class="saved-confirm"><p>' + label + '</p><div class="saved-actions">' +
    button('confirm',pending?.action==='delete-account'?ui('מחיקה לצמיתות','Delete permanently'):pending?.action==='logout-clear'?ui('יציאה וניקוי','Sign out and clear'):ui('מחיקת הסל','Delete basket'),id,{kind:destructive?'secondary saved-danger':'primary'}) +
    button('cancel',ui('ביטול','Cancel')) + '</div></div>';

  function editorMarkup() {
    const field = (name,label,limit) => '<label for="saved-editor-' + name + '">' + label + '</label>' +
      '<input id="saved-editor-' + name + '" name="' + name + '" maxlength="' + limit + '"' +
      (name === 'name' ? ' required' : '') + ' value="' + text(editor[name] ?? '') +
      '" dir="auto"' + (busy ? ' disabled' : '') + '>';
    return '<form class="saved-editor" data-saved-form="edit" data-saved-id="' + text(editor.id) + '">' +
      storageNotice +
      field('name',ui('שם הסל','Basket name'),80) +
      '<label for="saved-editor-description">'+ui('תיאור','Description')+'</label>'+
      '<textarea name="description" id="saved-editor-description" rows="2" dir="auto" maxlength="240"'+
      (busy?' disabled':'')+'>'+text(editor.description??'')+'</textarea>'+
      field('tag',ui('תג','Tag'),32) + '<div class="saved-actions"><button type="submit" class="primary"' +
      (busy ? ' disabled' : '') + '>' + ui('שמירת שינויים','Save changes') + '</button>' +
      button('edit-cancel',ui('ביטול','Cancel'),editor.id) + '</div></form>';
  }

  function itemMarkup(item) {
    const size = Object.keys(item.items).length;
    const active = getActiveId() === item.id;
    const count = size?text(countItems(item.items)):ui('סל ריק','Empty basket');
    const sample=preview(item.items).slice(0,3).map(name=>'<bdi>'+text(name)+'</bdi>').join(' · ');
    const title = '<span class="saved-summary"><span class="saved-title"><bdi>' + text(item.name) + '</bdi>' +
      (active ? '<span class="saved-current">' + ui('סל פעיל','Active') + '</span>' : '') + '</span>' +
      (item.description ? '<bdi class="saved-description">' + text(item.description) + '</bdi>' : '') +
      '<span class="saved-details">' + count + (sample?'<span class="saved-sample">'+sample+'</span>':'') +
      (item.tag ? '<bdi class="saved-tag">' + text(item.tag) + '</bdi>' : '') + '</span></span>';
    const open = button('open',title + '<span class="saved-go">' + (active?ui('חזרה לסל','Return to basket'):ui('פתיחה','Open')) +
      '<span aria-hidden="true"></span></span>',item.id,{kind:'saved-open',disabled:!!editor});
    return '<article class="saved-card" data-active="' + active + '">' +
      (editor?.id === item.id ? editorMarkup() : '<h3>' + open + '</h3><div class="saved-tools">' +
        (compareBasket && size ? button('compare',ui('השוואה מחדש','Compare again'),item.id,{kind:'saved-compare',disabled:!size || !!editor}) : '') +
        '<details><summary>'+ui('עוד','More')+'</summary>'+button('edit',ui('עריכת פרטים','Edit details'),item.id,{kind:'saved-edit',disabled:!!editor}) +
        button('remove',ui('מחיקה','Delete'),item.id,{kind:'saved-danger',disabled:!!editor}) + '</details></div>') +
      (pending?.id === item.id && pending.action === 'remove'
        ? confirmation(item.id,ui('למחוק מכל המכשירים את ','Delete from every device ')+'<bdi>'+text(item.name)+'</bdi>?'+(active?ui(' המוצרים יישארו בסל זמני.',' Items will stay in a temporary basket.'):''),true) : '') +
      '</article>';
  }

  function createMarkup() {
    const saving=intent==='active',disabled=busy?' disabled':'';
    if(saving&&!busy)reviewed=JSON.stringify(getBasket());
    const title=saving?ui('שמירת הסל','Save basket'):ui('יצירת סל ריק','Create empty basket');
    return '<form class="saved-create" data-saved-form="create"><h2>'+title+'</h2>'+
      (saving?'<p>'+text(countItems(getBasket()))+'</p>':'')+
      '<label for="new-saved-basket-name">'+ui('שם הסל','Basket name')+'</label>'+
      '<input required maxlength="80" id="new-saved-basket-name" name="name" enterkeyhint="done" dir="auto" value="'+text(saveName)+'"'+disabled+'>'+
      (duplicate?'<p>'+ui('כבר יש סל זהה בשם הזה.','You already have this basket with the same name.')+'</p>'+
        button('use-existing',ui('פתיחת הסל הקיים','Open existing basket'),'',{kind:'primary'}):'')+
      storageNotice+'<div class="saved-actions"><button type="submit" class="primary" data-saved-create="'+intent+'"'+disabled+'>'+
      (duplicate?ui('שמירת עותק נוסף','Save another copy'):saving?deferred?ui('שמירה ומעבר','Save and switch'):ui('שמירה ופתיחה','Save and open'):title)+'</button>'+
      button('create-cancel',ui('ביטול','Cancel'))+'</div></form>';
  }

  function filterRows(){
    const query=filter.trim().toLowerCase();
    const cards=Array.from(panel.querySelectorAll('.saved-card'));
    for(const card of cards)card.hidden=!card.textContent.toLowerCase().includes(query);
    const empty=panel.querySelector('.saved-no-match');
    if(empty)empty.hidden=cards.some(card=>!card.hidden);
  }

  function render() {
    if (!panel.isConnected) return;
    const status = '<p class="dialog-status" role="status" aria-live="polite">' + text(switching||message) + '</p>';
    if (blocked) {
      panel.innerHTML = status + '<div class="saved-actions">' +
        button('return-basket',ui('חזרה לסל הפעיל','Return to active basket'),'',{kind:'primary'}) +
        button('refresh',ui('ניסיון נוסף','Try again')) + '</div>';
      return;
    }
    if (!state) {
      panel.innerHTML = status + (busy ? '<p>' + ui('טוענים…','Loading…') + '</p>' : button('refresh',ui('ניסיון נוסף','Try again')));
      return;
    }
    if (!state.enabled) {
      panel.innerHTML = status + '<p class="dialog-copy">' +
        ui('שמירת סלים בחשבון עדיין לא זמינה. אפשר להמשיך להשתמש בסל הפעיל במכשיר הזה.',
          'Account saves are unavailable. You can continue using the active basket on this device.') + '</p>';
      return;
    }
    if (!state.signedIn) {
      panel.innerHTML = status + (intent==='active'&&full()?'<h2>'+ui('התחברות כדי לשמור את הסל בחשבון','Sign in to save this basket')+'</h2><p>'+text(countItems(getBasket()))+'</p>':'')+'<p class="dialog-copy">' +
        ui('ההתחברות היא רשות. להשוואה כאורחים מספיק הסל במכשיר הזה. לסנכרון בין מכשירים, שיקשוק מקבלת מזהה חשבון מ־Google ושומרת ב־Cloudflare את המזהה לאחר גיבוב ואת הסלים שבחרתם לשמור.',
          'Sign-in is optional. Guests can compare prices with the basket on this device. To sync across devices, ChicShuk receives an account identifier from Google and stores a hashed version and your saved baskets on Cloudflare.') +
        ' ' + privacyLink + '</p>' +
        button('sign-in',ui('התחברות עם Google','Sign in with Google'),'',{kind:'primary'})+
        (!account?button('return-basket',ui('המשך במכשיר הזה','Continue on this device')):'');
      return;
    }
    if (account) {
      panel.innerHTML = status + '<section class="account-controls"><h2>' + ui('מחוברים עם Google','Signed in with Google') + '</h2><p>' +
        ui('החשבון מחובר באמצעות Google. יציאה רגילה משאירה את הסל הפעיל ואת המיקום השמור בדפדפן. במכשיר משותף מומלץ לצאת ולנקות את נתוני הקנייה.',
          'Signed in with Google. Signing out keeps the active basket and saved location in this browser. On shared devices, choose sign out and clear shopping data.') + '</p>' +
        '<div class="saved-actions"><button data-action="saved-baskets" class="primary">'+ui('הסלים שלי','My baskets')+'</button>'+
        '<button data-action="privacy-info" class="secondary">'+ui('הגדרות פרטיות','Privacy settings')+'</button></div>'+
        '<p>'+ui('טיוטת הלשונית תימחק ביציאה.','Signing out removes the tab draft.')+'</p><div class="saved-actions">' + button('logout',ui('יציאה מהחשבון','Sign out')) +
        button('logout-clear',ui('יציאה וניקוי נתוני הקנייה','Sign out and clear shopping data')) + '</div>' +
        (pending?.action === 'logout-clear' ? confirmation('',ui(
          'לצאת ולמחוק מהדפדפן בכתובת הזו את הסל המקומי, המיקום וכל שינוי שלא סונכרן? הסלים בחשבון יישמרו.',
          'Sign out and erase the local basket, location and unsynced edits for this site in this browser? Saved baskets stay in your account.'),true) : '') +
        '</section><section class="account-controls"><h2>' +
        ui('מחיקת חשבון','Delete account') + '</h2><p>' +
        ui('מחיקת חשבון שיקשוק מסירה את כל הסלים השמורים ומנקה גם את נתוני הקנייה בדפדפן הזה.',
          'Deleting your ChicShuk account removes all saved baskets and clears shopping data in this browser.') + '</p>' +
        button('delete-account',ui('מחיקת החשבון והסלים','Delete account and baskets'),'',{kind:'secondary saved-danger'}) +
        (pending?.action === 'delete-account' ? confirmation('',ui('למחוק את חשבון שיקשוק ואת כל הסלים? גם הסל המקומי, המיקום ושינויים שלא סונכרנו יימחקו.',
          'Delete your ChicShuk account and all baskets? Your local basket, location and unsynced edits will also be erased.'),true) : '') + '</section>';
      return;
    }
    if(pending?.action==='switch'){
      panel.innerHTML=status+'<section class="saved-confirm"><h2>'+ui('לעבור בלי לשמור את הקנייה?','Switch without saving your shopping?')+'</h2><p>'+
        ui('לא ניתן לשמור טיוטה נוספת בלשונית.','This tab cannot store another draft.')+' '+text(countItems(getBasket()))+' → <bdi>'+
        text(pending.target.name)+'</bdi></p><div class="saved-actions">'+button('save-switch',ui('שמירה ומעבר','Save and switch'),'',{kind:'primary'})+
        button('discard-switch',ui('מעבר בלי לשמור','Switch without saving'),'',{kind:'secondary saved-danger'})+button('cancel',ui('ביטול','Cancel'))+'</div></section>';
      return;
    }
    if(editor||intent){
      panel.innerHTML=status+(editor?editorMarkup():createMarkup());
      return;
    }
    const draft=getDraft?.(state.draftScope);
    const rows=[...state.baskets].sort((a,b)=>Number(b.id===getActiveId())-Number(a.id===getActiveId())||b.updatedAt-a.updatedAt);
    const list=rows.length?'<div class="saved-rows">'+rows.map(itemMarkup).join('')+'</div>':
      '<p class="dialog-copy">'+ui('עדיין אין סלים שמורים.','You have no saved baskets yet.')+'</p>';
    panel.innerHTML=status+'<section class="saved-list"><div class="saved-actions">'+
      (!getActiveId()?button('return-basket',ui('סל זמני','Temporary basket')+' · '+text(countItems(getBasket()))):'')+
      (full()?button('create-active',ui('שמירת הסל','Save basket'),'',{kind:'primary'}):'')+
      (draft&&!full()?button('restore',ui('חזרה לטיוטה בלשונית','Return to tab draft')+' · '+text(countItems(draft))):'')+
      button('create-empty',ui('סל חדש','New basket'))+'</div><p class="picker-status">'+text(activeLabel())+'</p>'+
      (rows.length>5?'<label>'+ui('חיפוש בסלים','Find a basket')+'<input type="search" id="saved-filter" value="'+text(filter)+'"></label><p hidden class="saved-no-match" role="status">'+ui('אין התאמות','No matches')+'</p>':'')+list+'</section>';
    filterRows();
  }

  async function refresh() {
    const selected=getActiveId();
    state = await savedBasketRequest();
    if (!panel.isConnected||!currentPage()||getActiveId()!==selected) return;
    if (state.signedIn) {
      onList?.(state.baskets);
      if(intent==='active'&&!full())intent='';
    }
    else if (state.signedIn === false) onSignOut?.();
  }

  function upsertItem(item) {
    state.baskets = [item,...state.baskets.filter(row => row.id !== item.id)];
  }

  async function mutate(run,after,flush = !account) {
    if (busy) return;
    busy = true;
    if(state)message='';
    render();
    try {
      if (flush && beforeAction && !(await beforeAction())) {
        blocked = true;
        message = ui('השינויים בסל הפעיל עדיין לא נשמרו.','Your active basket still has unsaved changes.');
        return;
      }
      if (blocked) {
        blocked = false;
        message = '';
        pending = null;
        editor = null;
      }
      if (!panel.isConnected||!currentPage()) return;
      await run();
    } catch (error) {
      message = ui('הפעולה לא הושלמה. אפשר לנסות שוב.','The action did not finish. Try again.');
      if (!currentPage()||!panel.isConnected)return;
      if (error.status === 401) {
        editor = null;
        state = {enabled:true,signedIn:false};
        onSignOut?.();
      } else if (error.status === 429) {
        message = ui('בקשות רבות בזמן קצר. נסו שוב בעוד דקה.','Too many requests. Try again in a minute.');
      } else if (error.code === 'limit') {
        message = ui('אפשר לשמור עד 100 סלים.','You can save up to 100 baskets.');
      } else if (error.code === 'conflict' || error.code === 'not_found') {
        try {
          await refresh();
          editor = null;
          message = ui('רשימת הסלים עודכנה. פתחו מחדש את הסל כדי להמשיך.',
            'The basket list was refreshed. Reopen your basket to continue.');
        } catch {
          message = ui('רשימת הסלים לא עודכנה. רעננו את הדף כדי להמשיך.','The basket list could not be refreshed. Reload the page to continue.');
        }
      }
    } finally {
      switching='';
      busy = false;
      render();
    }
    if(panel.isConnected&&currentPage()){
      if(pending?.action==='switch')focusAction('cancel');
      else after?.();
    }
  }

  function captureEditor(form) {
    for (const field of ['name','description','tag']) editor[field] = form.elements.namedItem(field).value;
  }

  panel.addEventListener('focusin',event=>{
    const field=event.target;
    if(!field.matches?.('input,textarea,.saved-notice a'))return;
    const bar=field.closest('form')?.querySelector('.saved-actions');
    if(bar&&field.getBoundingClientRect().bottom>bar.getBoundingClientRect().top-6){
      field.scrollIntoView({block:'center',behavior:'instant'});
    }
  });

  panel.addEventListener('input',event => {
    const input = event.target;
    if(input.id==='saved-filter'){filter=input.value;filterRows();return;}
    if (input.form?.dataset.savedForm === 'create'){
      saveName=input.value;
      if(duplicate){
        duplicate=null;render();
        const name=panel.querySelector('#new-saved-basket-name');
        name?.focus();name?.setSelectionRange(input.selectionStart,input.selectionEnd);
      }
    }
    else if (editor && input.form?.dataset.savedForm === 'edit') captureEditor(input.form);
  });

  panel.addEventListener('submit',event => {
    const form = event.target.closest('[data-saved-form]');
    if (!form) return;
    event.preventDefault();
    if (busy) return;
    pending = null;
    if (form.dataset.savedForm === 'create') {
      saveName=form.elements.namedItem('name').value.trim();
      if(!saveName||!intent||intent==='active'&&!full()){
        message=ui('בדקו את שם הסל והתכולה.','Check the basket name and contents.');
        render();panel.querySelector('#new-saved-basket-name')?.focus();return;
      }
      const items=intent==='active'?{...getBasket()}:{};
      if(intent==='active'&&reviewed!==JSON.stringify(items)){
        message=ui('תכולת הסל השתנתה. בדקו ואשרו שוב.','Contents changed. Review and confirm again.');
        duplicate=null;render();return;
      }
      const payload=JSON.stringify({name:saveName,items,draftScope:state.draftScope});
      const matching=state.baskets.find(row=>row.name===saveName&&sameItems(row.items,items));
      if(matching&&matching!==duplicate&&!submission&&!requests?.pending(state.draftScope)){
        duplicate=matching;render();focusAction('use-existing');return;
      }
      duplicate=null;
      void mutate(async()=>{
        if(submission?.payload!==payload)submission={payload,requestId:requests?await requests.begin(state.draftScope,payload):crypto.randomUUID()};
        if(!panel.isConnected||!currentPage())return;
        const requestId=submission.requestId;
        const {basket}=await savedBasketRequest('','POST',{...JSON.parse(payload),requestId});
        if(!basket?.id||basket.version!==1||basket.name!==saveName||!sameItems(items,basket.items))throw Error('Unconfirmed basket');
        requests?.finish(requestId);
        upsertItem(basket);
        const target=deferred||basket;
        const changed=intent==='active'&&JSON.stringify(items)!==JSON.stringify(getBasket());
        intent='';saveName='';submission=null;deferred=null;
        if(!panel.isConnected||!currentPage()||changed){message=ui('נשמר עותק. הסל הפעיל השתנה.','Copy saved. The active basket changed.');return;}
        if(target===basket&&!Object.keys(items).length)openTarget(target);
        else loadBasket(target);
      });
    } else if (editor) {
      captureEditor(form);
      const {id,name,description,tag,version} = editor;
      void mutate(async () => {
        const {basket} = await savedBasketRequest('/' + id,'PATCH',{name,description,tag,version});
        if(basket?.id!==id||basket.version!==version+1||basket.name!==name.trim()||
          basket.tag!==tag.trim()||basket.description!==description.trim().replaceAll('\r\n','\n'))throw Error('Unconfirmed details');
        onSavedChange?.(basket);
        upsertItem(basket);
        editor = null;
        message = ui('השינויים נשמרו.','Changes saved.');
      },() => focusAction('edit',id));
    }
  });

  function openTarget(item){
    if(full()&&preserveDraft&&!preserveDraft(state.draftScope,getBasket())){
      pending={action:'switch',target:item,id:item.id};
      return;
    }
    loadBasket(item);
  }
  function begin(intentName){
    intent=intentName;pending=null;message='';
    render();panel.querySelector('#new-saved-basket-name')?.focus();
  }
  panel.addEventListener('click',event => {
    const control = event.target.closest('[data-saved-action]');
    if (!control || busy) return;
    const {savedAction:action,savedId:id} = control.dataset;
    const item = state?.baskets?.find(row => row.id === id);
    if(action==='use-existing'&&duplicate){
      const target=deferred||duplicate;
      if(!sameItems(duplicate.items,intent==='active'?getBasket():{})){duplicate=null;render();return;}
      const openingEmpty=intent==='empty';
      duplicate=null;intent='';deferred=null;
      void mutate(()=>openingEmpty?openTarget(target):loadBasket(target));
      return;
    }
    if(action==='create-active'&&full()){begin('active');return;}
    if(action==='create-empty'){begin('empty');return;}
    if(action==='create-cancel'){
      const prior=intent;intent='';saveName='';deferred=null;duplicate=null;requests?.finish(submission?.requestId);submission=null;message='';
      if(initialIntent==='active'&&returnToBasket){returnToBasket();return;}
      render();focusAction('create-'+prior);return;
    }
    if(action==='restore'&&!full()){
      const draft=getDraft?.(state.draftScope);
      if(draft)void mutate(()=>restoreDraft?.(draft));
      return;
    }
    if(pending?.action==='switch'){
      const target=pending.target;
      if(action==='save-switch'){deferred=target;begin('active');return;}
      if(action==='discard-switch'){pending=null;void mutate(()=>loadBasket(target));return;}
      if(action==='cancel'){pending=null;render();focusAction('open',target.id);return;}
    }
    if (action === 'return-basket') {returnToBasket?.();return;}
    if (action === 'refresh') {void mutate(refresh);return;}
    if (action === 'sign-in') {
      void mutate(async () => {
        if(intent==='active'&&prepareLogin&&!prepareLogin(saveName)) {
          message=ui('לא ניתן לשמור את הקנייה בזמן ההתחברות. חזרו לסל והעתיקו אותו לפני היציאה.','Cannot retain shopping through sign-in. Return to the basket and copy it before leaving.');
          return;
        }
        const {url} = await savedBasketRequest('/auth/start','POST',{
          english:isEnglish(),returnTo:account?'account':'saved-baskets'
        });
        const target = new URL(url);
        if (target.origin !== 'https://accounts.google.com' || target.pathname !== '/o/oauth2/v2/auth') throw new Error('Unexpected sign-in URL');
        globalThis.location.assign(target.href);
      },undefined,false);
      return;
    }
    if (action === 'logout') {
      void mutate(async () => {
        await savedBasketRequest('/auth/logout','POST');
        state = {enabled:true,signedIn:false};
        onSignOut?.();
        pending = null;
        message = ui('יצאתם מהחשבון.','Signed out.');
      },() => focusAction('sign-in'));
      return;
    }
    if (action === 'edit' && item) {
      pending = null;
      editor = {...item};
      render();
      panel.querySelector('#saved-editor-name')?.focus();
      return;
    }
    if (action === 'edit-cancel') {
      editor = null;
      render();
      focusAction('edit',id);
      return;
    }
    if (item && (action === 'open' || action === 'compare' && Object.keys(item.items).length)) {
      if(action==='open'&&id===getActiveId()&&returnToBasket){returnToBasket();return;}
      if(getActiveId())switching=ui('מסיימים לשמור את ','Finishing save for ')+activeLabel()+ui(' לפני מעבר אל ',' before switching to ')+item.name;
      void mutate(() => action === 'open' ? openTarget(item) : compareBasket?.(item,filter));
      return;
    }
    if ((action === 'remove' && item) || action === 'delete-account' || action === 'logout-clear') {
      pending = {action,id,version:item?.version};
      render();
      focusAction('cancel');
      return;
    }
    if (action === 'cancel') {
      const previous = pending;
      pending = null;
      render();
      if (previous) focusAction(previous.action,previous.id);
      return;
    }
    if (action !== 'confirm' || !pending || pending.id !== id) return;
    const {action:operation,version} = pending;
    pending = null;
    if (operation === 'remove' && item) {
      const visible=[...panel.querySelectorAll('[data-saved-action="open"]')].filter(c=>c.dataset.savedAction==='open'&&!c.closest('.saved-card')?.hidden);
      const index=visible.findIndex(c=>c.dataset.savedId===item.id);
      const next=visible[index+1]||visible[index-1];
      void mutate(async () => {
        await savedBasketRequest('/' + item.id,'DELETE',{version});
        state.baskets = state.baskets.filter(row => row.id !== item.id);
        onSavedRemove?.(item.id);
        message = ui('הסל נמחק.','Basket deleted.');filter='';
      },()=>next?focusAction('open',next.dataset.savedId):focusAction('create-empty'));
    } else if (operation === 'delete-account' || operation === 'logout-clear') {
      void mutate(async () => {
        if (operation === 'delete-account') await savedBasketRequest('/auth/account','DELETE');
        else await savedBasketRequest('/auth/logout','POST');
        state = {enabled:true,signedIn:false};
        onSignOut?.();
        message = operation === 'delete-account'
          ? ui('החשבון והסלים השמורים נמחקו.','The account and saved baskets were deleted.')
          : ui('יצאתם מהחשבון.','Signed out.');
        try { clearDevice(); }
        catch {
          message += ui(' לא הצלחנו לאמת את הניקוי. יש לנקות את נתוני האתר בהגדרות הדפדפן.',
            ' Cleanup could not be confirmed. Clear site data in your browser settings.');
        }
      },() => focusAction('sign-in'));
    }
  });
  filter=returnFocus?.filter||'';
  void mutate(refresh,()=>{
    if(intent)panel.querySelector('#new-saved-basket-name')?.focus();
    else if(returnFocus){
      focusAction('compare',returnFocus.id);
      globalThis.scrollTo?.({top:returnFocus.top,behavior:'instant'});
    }
  },false);
}
