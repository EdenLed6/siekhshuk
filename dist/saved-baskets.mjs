const endpoint = '/api/saved-baskets';

export async function savedBasketRequest(path = '', method = 'GET', body) {
  const options = {method,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)};
  if (body !== undefined) {
    options.headers = {'Content-Type':'application/json'};
    options.body = JSON.stringify(body);
  }
  const response = await fetch(endpoint + path,options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error('Saved baskets request failed'),{status:response.status,code:data.error});
  return data;
}

export function connectSavedBaskets(panel,{
  ui,escapeHtml,isEnglish,getBasket,loadBasket,loginFailed,
  view='saved',compareBasket,getActiveId=()=>null,onSavedChange,onSavedRemove,onSignOut,clearDevice,onList,beforeAction,returnToBasket
}) {
  const account = view === 'account';
  let state, editor = null, pending = null, busy = false, saveName = '';
  let message = loginFailed ? ui('ההתחברות לא הושלמה. אפשר לנסות שוב.','Sign-in did not finish. Try again.') : '';
  let blocked = false;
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
  const focusAction = (action,id='') => [...panel.querySelectorAll('[data-saved-action]')]
    .find(control => control.dataset.savedAction === action && control.dataset.savedId === id && !control.disabled)?.focus();
  const confirmation = (id,label,destructive=false) => '<div class="saved-confirm"><p>' + label + '</p><div class="saved-actions">' +
    button('confirm',ui('אישור','Confirm'),id,{kind:destructive?'secondary saved-danger':'primary'}) +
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
    const count = !size ? ui('סל ריק','Empty basket') :
      size === 1 ? ui('מוצר אחד','1 product') : size + ui(' מוצרים',' products');
    const title = '<span class="saved-summary"><span class="saved-title"><bdi>' + text(item.name) + '</bdi>' +
      (active ? '<span class="saved-current">' + ui('סל פעיל','Active') + '</span>' : '') + '</span>' +
      (item.description ? '<bdi class="saved-description">' + text(item.description) + '</bdi>' : '') +
      '<span class="saved-details">' + count +
      (item.tag ? '<bdi class="saved-tag">' + text(item.tag) + '</bdi>' : '') + '</span></span>';
    const open = button('open',title + '<span class="saved-go">' + ui('פתיחה','Open') +
      '<span aria-hidden="true"></span></span>',item.id,{kind:'saved-open',disabled:!!editor});
    return '<article class="saved-card" data-active="' + active + '">' +
      (editor?.id === item.id ? editorMarkup() : '<h3>' + open + '</h3><div class="saved-tools">' +
        (compareBasket ? button('compare',ui('השוואה מחדש','Compare again'),item.id,{kind:'saved-compare',disabled:!size || !!editor}) : '') +
        button('edit',ui('עריכה','Edit'),item.id,{kind:'saved-edit',disabled:!!editor}) +
        button('remove',ui('מחיקה','Delete'),item.id,{kind:'saved-danger',disabled:!!editor}) + '</div>') +
      (pending?.id === item.id && pending.action === 'remove'
        ? confirmation(item.id,ui('למחוק את הסל השמור מכל המכשירים?','Delete this saved basket from every device?'),true) : '') +
      '</article>';
  }

  function createMarkup() {
    const canCopy = !getActiveId() && Object.keys(getBasket()).length > 0;
    const disabled = busy || editor ? ' disabled' : '';
    return '<form class="saved-create" data-saved-form="create">' + storageNotice + '<label for="new-saved-basket-name">' +
      ui('שם לסל החדש','Name for the new basket') + '</label><input required maxlength="80" id="new-saved-basket-name" name="name" value="' +
      text(saveName) + '" dir="auto"' + disabled + '><div class="saved-actions"><button class="primary" type="submit" data-saved-create="empty"' +
      disabled + '>' + ui('יצירת סל ריק','Create empty basket') + '</button>' +
      (canCopy ? '<button class="secondary" type="submit" data-saved-create="active"' + disabled + '>' +
      ui('יצירה מהסל הפעיל','Create from active basket') + '</button>' : '') + '</div></form>';
  }

  function render() {
    if (!panel.isConnected) return;
    const status = '<p class="dialog-status" role="status" aria-live="polite">' + text(message) + '</p>';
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
      panel.innerHTML = status + '<p class="dialog-copy">' +
        ui('ההתחברות היא רשות. להשוואה כאורחים מספיק הסל במכשיר הזה. לסנכרון בין מכשירים, שיקשוק מקבלת מזהה חשבון מ־Google ושומרת ב־Cloudflare את המזהה לאחר גיבוב ואת הסלים שבחרתם לשמור.',
          'Sign-in is optional. Guests can compare prices with the basket on this device. To sync across devices, ChicShuk receives an account identifier from Google and stores a hashed version and your saved baskets on Cloudflare.') +
        ' ' + privacyLink + '</p>' +
        button('sign-in',ui('התחברות עם Google','Sign in with Google'),'',{kind:'primary'});
      return;
    }
    if (account) {
      panel.innerHTML = status + '<section class="account-controls"><h2>' + ui('התחברות','Sign-in') + '</h2><p>' +
        ui('החשבון מחובר באמצעות Google. יציאה רגילה משאירה את הסל הפעיל ואת המיקום השמור בדפדפן. במכשיר משותף מומלץ לצאת ולנקות את נתוני הקנייה.',
          'Signed in with Google. Signing out keeps the active basket and saved location in this browser. On shared devices, choose sign out and clear shopping data.') + '</p>' +
        '<div class="saved-actions">' + button('logout',ui('יציאה מהחשבון','Sign out')) +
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
    const list = state.baskets.length ? '<div class="saved-rows">' + state.baskets.map(itemMarkup).join('') + '</div>' :
      '<p class="dialog-copy">' + ui('עדיין אין סלים שמורים.','You have no saved baskets yet.') + '</p>';
    panel.innerHTML = status + createMarkup() + '<section class="saved-list"><h2>' +
      ui('הסלים שלי','My saved baskets') + '</h2>' + list + '</section>';
  }

  async function refresh() {
    state = await savedBasketRequest();
    if (!panel.isConnected) return;
    if (state.signedIn) onList?.(state.baskets);
    else if (state.signedIn === false) onSignOut?.();
  }

  function upsertItem(item) {
    state.baskets = [item,...state.baskets.filter(row => row.id !== item.id)];
  }

  async function mutate(run,after,flush = !account) {
    if (busy) return;
    busy = true;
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
      if (!panel.isConnected) return;
      await run();
    } catch (error) {
      message = ui('הפעולה לא הושלמה. אפשר לנסות שוב.','The action did not finish. Try again.');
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
      busy = false;
      render();
    }
    after?.();
  }

  function captureEditor(form) {
    for (const field of ['name','description','tag']) editor[field] = form.elements.namedItem(field).value;
  }

  panel.addEventListener('input',event => {
    const input = event.target;
    if (input.form?.dataset.savedForm === 'create') saveName = input.value;
    else if (editor && input.form?.dataset.savedForm === 'edit') captureEditor(input.form);
  });

  panel.addEventListener('submit',event => {
    const form = event.target.closest('[data-saved-form]');
    if (!form) return;
    event.preventDefault();
    if (busy) return;
    pending = null;
    if (form.dataset.savedForm === 'create') {
      saveName = form.elements.namedItem('name').value;
      const items = event.submitter?.dataset.savedCreate === 'active' ? {...getBasket()} : {};
      void mutate(async () => {
        const {basket} = await savedBasketRequest('','POST',{name:saveName,items});
        upsertItem(basket);
        saveName = '';
        message = ui('הסל נשמר.','Basket saved.');
        if (panel.isConnected) loadBasket(basket);
      });
    } else if (editor) {
      captureEditor(form);
      const {id,name,description,tag,version} = editor;
      void mutate(async () => {
        const {basket} = await savedBasketRequest('/' + id,'PATCH',{name,description,tag,version});
        onSavedChange?.(basket);
        upsertItem(basket);
        editor = null;
        message = ui('השינויים נשמרו.','Changes saved.');
      },() => focusAction('edit',id));
    }
  });

  panel.addEventListener('click',event => {
    const control = event.target.closest('[data-saved-action]');
    if (!control || busy) return;
    const {savedAction:action,savedId:id} = control.dataset;
    const item = state?.baskets?.find(row => row.id === id);
    if (action === 'return-basket') {returnToBasket?.();return;}
    if (action === 'refresh') {void mutate(refresh);return;}
    if (action === 'sign-in') {
      void mutate(async () => {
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
      void mutate(() => action === 'open' ? loadBasket(item) : compareBasket?.(item));
      return;
    }
    if ((action === 'remove' && item) || action === 'delete-account' || action === 'logout-clear') {
      pending = {action,id,version:item?.version};
      render();
      focusAction('confirm',id);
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
      void mutate(async () => {
        await savedBasketRequest('/' + item.id,'DELETE',{version});
        state.baskets = state.baskets.filter(row => row.id !== item.id);
        onSavedRemove?.(item.id);
        message = ui('הסל נמחק.','Basket deleted.');
      },() => panel.querySelector('#new-saved-basket-name')?.focus());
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
  void mutate(refresh);
}
