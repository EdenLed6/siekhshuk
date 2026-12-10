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

export function connectSavedBaskets(panel,{ui,escapeHtml,isEnglish,getBasket,loadBasket,loginFailed}) {
  let state, busy = false, pending = null, saveName = '';
  let message = loginFailed ? ui('ההתחברות לא הושלמה. אפשר לנסות שוב.','Sign-in did not finish. Try again.') : '';
  const text = value => escapeHtml(value);
  const currentItems = () => Object.entries(getBasket());
  const button = (action,label,id = '',kind = 'secondary') =>
    '<button type="button" class="' + kind + '" data-saved-action="' + action + '" data-saved-id="' + text(id) + '"' +
      (busy ? ' disabled' : '') + '>' + label + '</button>';
  const confirm = (item, label) => '<div class="dialog-field"><p>' + label + '</p><div>' +
    button('confirm',ui('אישור','Confirm'),item,'primary') + ' ' + button('cancel',ui('ביטול','Cancel')) + '</div></div>';
  const itemMarkup = item => {
    const remove = pending?.action === 'remove' && pending.id === item.id;
    const replace = pending?.action === 'open' && pending.id === item.id;
    const size = Object.keys(item.items).length;
    return '<div class="dialog-field"><strong dir="auto">' + text(item.name) + '</strong><p class="hint">' +
      size + ui(' מוצרים שונים',' distinct products') + '</p><div>' +
      button('open',ui('פתיחת סל','Open basket'),item.id) + '</div>' +
      (replace ? confirm(item.id,ui('הסל השמור יחליף את הסל הפעיל במכשיר הזה.','The saved basket will replace the active basket on this device.')) : '') +
      '<details><summary>' + ui('שינוי שם או מחיקה','Rename or delete') + '</summary><form class="dialog-field" data-saved-form="rename" data-saved-id="' + text(item.id) + '">' +
      '<label for="basket-name-' + text(item.id) + '">' + ui('שם הסל','Basket name') + '</label><input required maxlength="80" id="basket-name-' +
      text(item.id) + '" name="name" value="' + text(item.name) + '" dir="auto"><div><button class="secondary"' + (busy ? ' disabled' : '') + '>' +
      ui('שמירת השם','Save name') + '</button> ' + button('remove',ui('מחיקת סל','Delete basket'),item.id) + '</div></form>' +
      (remove ? confirm(item.id,ui('למחוק את הסל השמור מכל המכשירים?','Delete this saved basket from every device?')) : '') + '</details></div>';
  };
  function render() {
    if (!panel.isConnected) return;
    const status = '<p class="dialog-status" role="status" aria-live="polite">' + text(message) + '</p>';
    const refresh = '<div class="dialog-action">' + button('refresh',ui('ניסיון נוסף','Try again')) + '</div>';
    if (!state) {
      panel.innerHTML = status + (busy ? '<p>' + ui('טוענים סלים שמורים…','Loading saved baskets…') + '</p>' : refresh);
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
        ui('התחברו עם Google כדי לשמור סלים ולהשתמש בהם במכשירים נוספים. הסל הפעיל במכשיר הזה יישמר.',
          'Sign in with Google to save and reuse baskets across devices. The active basket on this device is kept.') + '</p>' +
        button('sign-in',ui('התחברות עם Google','Sign in with Google'),'','primary');
      return;
    }
    const name = ui('שם לסל החדש','Name for the new basket');
    const save = currentItems().length
      ? '<form class="dialog-field" data-saved-form="create"><label for="new-saved-basket-name">' + name +
        '</label><input required maxlength="80" id="new-saved-basket-name" name="name" value="' + text(saveName) +
        '" dir="auto"><button class="primary"' + (busy ? ' disabled' : '') + '>' + ui('שמירת הסל הפעיל','Save active basket') + '</button></form>'
      : '<p class="hint">' + ui('הוסיפו מוצרים לסל הפעיל כדי לשמור אותו.','Add products to the active basket before saving it.') + '</p>';
    const items = state.baskets.length ? state.baskets.map(itemMarkup).join('') :
      '<p class="dialog-copy">' + ui('עדיין אין סלים שמורים.','You have no saved baskets yet.') + '</p>';
    panel.innerHTML = status + save + '<hr class="divider">' + items + '<hr class="divider"><div>' +
      button('logout',ui('יציאה מהחשבון','Sign out')) + ' ' + button('delete-account',ui('מחיקת החשבון והסלים','Delete account and baskets')) + '</div>' +
      (pending?.action === 'delete-account' ? confirm('',ui('למחוק את חשבון שיקשוק ואת כל הסלים השמורים? הסל הפעיל במכשיר יישאר.',
        'Delete your ChicShuk account and every saved basket? The active basket on this device will be kept.')) : '');
    if (pending?.id) {
      for (const details of panel.querySelectorAll('details')) {
        if (details.querySelector('form')?.dataset.savedId === pending.id && pending.action === 'remove') details.open = true;
      }
    }
  }
  async function mutate(run) {
    if (busy) return;
    busy = true;
    render();
    try {
      await run();
    } catch (error) {
      message = ui('פעולת הסל לא הצליחה. נסו שוב.','The basket action failed. Try again.');
      if (error.status === 401 || error.status === 409) {
        if (error.code === 'conflict') message = ui('הסל השתנה במכשיר אחר. הרשימה עודכנה.','The basket changed on another device. The list has been refreshed.');
        if (error.code === 'limit') message = ui('אפשר לשמור עד 100 סלים.','You can save up to 100 baskets.');
        if (error.status === 401) state = {enabled:true,signedIn:false};
        else {
          try {state = await savedBasketRequest();}
          catch {message = ui('הרשימה לא עודכנה. פתחו אותה מחדש.','The list could not be refreshed. Reopen it to try again.');}
        }
      }
    } finally {
      busy = false;
      render();
    }
  }
  const refresh = () => mutate(async () => {state = await savedBasketRequest();});
  const nameOf = form => form.elements.namedItem('name').value;
  panel.addEventListener('submit',event => {
    const form = event.target.closest('[data-saved-form]');
    if (!form) return;
    event.preventDefault();
    if (busy) return;
    const item = state?.baskets?.find(row => row.id === form.dataset.savedId);
    const name = nameOf(form);
    pending = null;
    if (form.dataset.savedForm === 'create') {
      saveName = name;
      void mutate(async () => {
        await savedBasketRequest('','POST',{name,items:getBasket()});
        saveName = '';
        state = await savedBasketRequest();
        message = ui('הסל נשמר.','Basket saved.');
      });
    } else if (item) {
      void mutate(async () => {
        await savedBasketRequest('/' + item.id,'PATCH',{name,version:item.version});
        state = await savedBasketRequest();
        message = ui('שם הסל עודכן.','Basket name updated.');
      });
    }
  });
  panel.addEventListener('click',event => {
    const control = event.target.closest('[data-saved-action]');
    if (!control || busy) return;
    const {savedAction:action,savedId:id} = control.dataset;
    const item = state?.baskets?.find(row => row.id === id);
    if (action === 'refresh') {void refresh();return;}
    if (action === 'sign-in') {
      void mutate(async () => {
        const {url} = await savedBasketRequest('/auth/start','POST',{english:isEnglish()});
        const target = new URL(url);
        if (target.origin !== 'https://accounts.google.com' || target.pathname !== '/o/oauth2/v2/auth') throw new Error('Unexpected sign-in URL');
        globalThis.location.assign(target.href);
      });
      return;
    }
    if (action === 'logout') {
      void mutate(async () => {
        await savedBasketRequest('/auth/logout','POST');
        state = {enabled:true,signedIn:false};
        pending = null;
        message = ui('יצאתם מהחשבון.','Signed out.');
      });
      return;
    }
    if (action === 'open' && item) {
      const current = currentItems();
      if (!current.length || (current.length === Object.keys(item.items).length && current.every(([key,n]) => item.items[key] === n))) {
        loadBasket(item.items);
        return;
      }
    }
    if ((action === 'open' || action === 'remove') && item || action === 'delete-account') {
      pending = {action,id};
      render();
      panel.querySelector('[data-saved-action="confirm"]')?.focus();
      return;
    }
    if (action === 'cancel') {pending = null;render();return;}
    if (action !== 'confirm' || !pending || pending.id !== id) return;
    const operation = pending.action;
    pending = null;
    if (operation === 'open' && item) {loadBasket(item.items);return;}
    if (operation === 'remove' && item) {
      void mutate(async () => {
        await savedBasketRequest('/' + item.id,'DELETE',{version:item.version});
        state = await savedBasketRequest();
        message = ui('הסל נמחק.','Basket deleted.');
      });
    } else if (operation === 'delete-account') {
      void mutate(async () => {
        await savedBasketRequest('/auth/account','DELETE');
        state = {enabled:true,signedIn:false};
        message = ui('החשבון והסלים השמורים נמחקו.','The account and saved baskets were deleted.');
      });
    }
  });
  void refresh();
}
