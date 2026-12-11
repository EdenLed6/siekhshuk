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
  view='saved',compareBasket,findProducts,productName
}) {
  const account = view === 'account';
  let state, editor = null, pending = null, busy = false, saveName = '';
  let message = loginFailed ? ui('ההתחברות לא הושלמה. אפשר לנסות שוב.','Sign-in did not finish. Try again.') : '';
  let searchQuery = '', searchResults = [], searchMessage = '', searchRevision = 0, searchTimer;
  const text = value => escapeHtml(value);
  const currentItems = () => Object.entries(getBasket());
  const names = id => productName?.(id) || id;
  const button = (action,label,id = '',{kind='secondary',disabled=false}={}) =>
    '<button type="button" class="' + kind + '" data-saved-action="' + action + '" data-saved-id="' + text(id) + '"' +
    (busy || disabled ? ' disabled' : '') + '>' + label + '</button>';
  const focusAction = (action,id='') => [...panel.querySelectorAll('[data-saved-action]')]
    .find(control => control.dataset.savedAction === action && control.dataset.savedId === id && !control.disabled)?.focus();
  const confirmation = (id,label,destructive=false) => '<div class="saved-confirm"><p>' + label + '</p><div class="saved-actions">' +
    button('confirm',ui('אישור','Confirm'),id,{kind:destructive?'secondary saved-danger':'primary'}) +
    button('cancel',ui('ביטול','Cancel')) + '</div></div>';

  function resetEditor() {
    editor = null;
    searchQuery = '';
    searchResults = [];
    searchMessage = '';
    searchRevision++;
    clearTimeout(searchTimer);
  }

  function productResultsMarkup() {
    return (searchMessage ? '<p class="hint" role="status">' + text(searchMessage) + '</p>' : '') +
      (searchResults.length ? '<ul>' + searchResults.map(product => {
        const inBasket = Object.hasOwn(editor.items,product.id);
        return '<li class="saved-line"><div><strong>' + text(product.name) + '</strong>' +
          (product.details ? '<small>' + text(product.details) + '</small>' : '') + '</div>' +
          button('add-product',inBasket ? ui('כבר בסל','In basket') : ui('הוספה','Add'),product.id,{disabled:inBasket}) + '</li>';
      }).join('') + '</ul>' : '');
  }

  function editorMarkup() {
    const lines = Object.entries(editor.items).map(([id,quantity],index) => {
      const inputId = 'saved-quantity-' + index;
      const product = names(id);
      return '<li class="saved-line"><div><strong>' + text(product) + '</strong>' +
        (product === id ? '' : '<small dir="ltr">' + text(id) + '</small>') + '</div>' +
        '<label for="' + inputId + '">' + ui('כמות','Quantity') + '</label><input id="' + inputId +
        '" type="number" required min="1" max="999" step="1" inputmode="numeric" data-saved-quantity="' + text(id) +
        '" value="' + text(quantity) + '" aria-label="' + text(ui('כמות של ','Quantity of ') + product) + '"' +
        (busy ? ' disabled' : '') + '>' +
        button('remove-product',ui('הסרה','Remove'),id,{kind:'secondary saved-danger'}) + '</li>';
    }).join('');
    const search = findProducts ? '<div class="saved-product-search"><label for="saved-product-search">' +
      ui('חיפוש מוצרים להוספה','Find products to add') + '</label><input id="saved-product-search" type="search" maxlength="120"' +
      ' autocomplete="off" data-saved-search value="' + text(searchQuery) + '"' + (busy ? ' disabled' : '') +
      '><div class="saved-product-results" data-saved-results aria-live="polite">' + productResultsMarkup() + '</div></div>' : '';
    return '<form class="saved-editor" data-saved-form="edit" data-saved-id="' + text(editor.id) + '">' +
      '<label for="saved-editor-name">' + ui('שם הסל','Basket name') + '</label><input id="saved-editor-name" required maxlength="80" name="name"' +
      ' value="' + text(editor.name) + '" dir="auto"' + (busy ? ' disabled' : '') + '>' +
      (lines ? '<ul class="saved-editor-items">' + lines + '</ul>' : '<p class="hint">' + ui('הסל ריק.','This basket is empty.') + '</p>') +
      search + '<div class="saved-actions"><button type="submit" class="primary"' + (busy ? ' disabled' : '') + '>' +
      ui('שמירת שינויים','Save changes') + '</button>' + button('edit-cancel',ui('ביטול','Cancel'),editor.id) + '</div></form>';
  }

  function itemMarkup(item) {
    const size = Object.keys(item.items).length;
    const editingAnother = editor !== null && editor.id !== item.id;
    const countLabel = size === 1 ? ui('מוצר אחד','1 product') : size + ui(' מוצרים',' products');
    return '<article class="saved-card"><h3 dir="auto">' + text(item.name) + '</h3><p class="hint">' +
      (size ? countLabel : ui('סל ריק','Empty basket')) + '</p>' +
      (editor?.id === item.id ? editorMarkup() :
        '<div class="saved-actions">' + button('edit',ui('עריכת סל','Edit basket'),item.id,{disabled:editingAnother}) +
        (compareBasket ? button('compare',ui('השוואה מחדש','Compare again'),item.id,{disabled:!size || editingAnother}) : '') +
        button('open',ui('פתיחת סל','Open basket'),item.id,{disabled:editingAnother}) +
        button('remove',ui('מחיקת סל','Delete basket'),item.id,{kind:'secondary saved-danger',disabled:editingAnother}) + '</div>') +
      (pending?.id === item.id && (pending.action === 'remove'
        ? confirmation(item.id,ui('למחוק את הסל השמור מכל המכשירים?','Delete this saved basket from every device?'),true)
        : confirmation(item.id,ui('הסל השמור יחליף את הסל הפעיל במכשיר הזה.','The saved basket will replace the active basket on this device.'))) || '') +
      '</article>';
  }

  function createMarkup() {
    const canCopy = currentItems().length > 0;
    return '<form class="saved-create" data-saved-form="create"><h2>' + ui('סל חדש','New basket') +
      '</h2><label for="new-saved-basket-name">' + ui('שם לסל החדש','Name for the new basket') +
      '</label><input required maxlength="80" id="new-saved-basket-name" name="name" value="' + text(saveName) +
      '" dir="auto"' + (busy ? ' disabled' : '') + '><div class="saved-actions"><button class="primary" type="submit" data-saved-create="empty"' +
      (busy ? ' disabled' : '') + '>' + ui('יצירת סל ריק','Create empty basket') + '</button>' +
      '<button class="secondary" type="submit" data-saved-create="active"' + (busy || !canCopy ? ' disabled' : '') + '>' +
      ui('יצירה מהסל הפעיל','Create from active basket') + '</button></div>' +
      (canCopy ? '' : '<p class="hint">' + ui('אפשר להוסיף מוצרים בקטלוג וליצור מהם סל שמור.','Add products in the catalog to create a saved copy of the active basket.') + '</p>') +
      '</form>';
  }

  function render() {
    if (!panel.isConnected) return;
    const status = '<p class="dialog-status" role="status" aria-live="polite">' + text(message) + '</p>';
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
        ui('התחברו עם Google כדי לשמור סלים ולהשתמש בהם במכשירים נוספים. הסל הפעיל במכשיר הזה יישמר.',
          'Sign in with Google to save and reuse baskets across devices. The active basket on this device is kept.') + '</p>' +
        button('sign-in',ui('התחברות עם Google','Sign in with Google'),'',{kind:'primary'});
      return;
    }
    if (account) {
      panel.innerHTML = status + '<section class="account-controls"><h2>' + ui('התחברות','Sign-in') + '</h2><p>' +
        ui('החשבון מחובר באמצעות Google.','This account is signed in with Google.') + '</p>' +
        button('logout',ui('יציאה מהחשבון','Sign out')) + '</section><section class="account-controls"><h2>' +
        ui('מחיקת חשבון','Delete account') + '</h2><p>' +
        ui('מחיקת חשבון שיקשוק מסירה את הסלים השמורים. הסל הפעיל נשמר במכשיר הזה.',
          'Deleting your ChicShuk account removes saved baskets. The active basket stays on this device.') + '</p>' +
        button('delete-account',ui('מחיקת החשבון והסלים','Delete account and baskets'),'',{kind:'secondary saved-danger'}) +
        (pending?.action === 'delete-account' ? confirmation('',ui('למחוק את החשבון ואת כל הסלים השמורים?',
          'Delete your account and all saved baskets?'),true) : '') + '</section>';
      return;
    }
    const list = state.baskets.length ? state.baskets.map(itemMarkup).join('') :
      '<p class="dialog-copy">' + ui('עדיין אין סלים שמורים.','You have no saved baskets yet.') + '</p>';
    panel.innerHTML = status + createMarkup() + '<section class="saved-list"><h2>' +
      ui('הסלים שלי','My saved baskets') + '</h2>' + list + '</section>';
  }

  async function refresh() {
    state = await savedBasketRequest();
  }

  function upsertItem(item) {
    state.baskets = [item,...state.baskets.filter(row => row.id !== item.id)];
  }

  async function mutate(run,after) {
    if (busy) return;
    busy = true;
    render();
    try {
      await run();
    } catch (error) {
      message = ui('הפעולה לא הושלמה. אפשר לנסות שוב.','The action did not finish. Try again.');
      if (error.status === 401) {
        resetEditor();
        state = {enabled:true,signedIn:false};
      } else if (error.code === 'limit') {
        message = ui('אפשר לשמור עד 100 סלים.','You can save up to 100 baskets.');
      } else if (error.code === 'conflict' || error.code === 'not_found') {
        try {
          await refresh();
          resetEditor();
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
    editor.name = form.elements.namedItem('name').value;
    editor.items = Object.fromEntries([...form.querySelectorAll('[data-saved-quantity]')].map(input =>
      [input.dataset.savedQuantity,input.value]));
  }

  function updateSearch(input) {
    searchQuery = input.value;
    searchResults = [];
    searchMessage = '';
    const query = searchQuery.trim();
    const revision = ++searchRevision;
    clearTimeout(searchTimer);
    const showResults = () => {
      const target = panel.querySelector('[data-saved-results]');
      if (target && editor && revision === searchRevision) target.innerHTML = productResultsMarkup();
    };
    if (query.length < 2) {showResults();return;}
    searchMessage = ui('מחפשים מוצרים…','Searching for products…');
    showResults();
    searchTimer = setTimeout(async () => {
      try {
        const matches = await findProducts(query);
        if (!panel.isConnected || revision !== searchRevision) return;
        searchResults = matches.slice(0,8);
        searchMessage = searchResults.length ? '' : ui('לא נמצאו מוצרים.','No products found.');
      } catch {
        if (!panel.isConnected || revision !== searchRevision) return;
        searchMessage = ui('החיפוש לא הצליח. אפשר לשנות את החיפוש ולנסות שוב.','Search did not finish. Change your query to try again.');
      }
      showResults();
    },250);
  }

  panel.addEventListener('keydown',event => {
    if (event.key === 'Enter' && event.target.matches('[data-saved-search]')) event.preventDefault();
  });

  panel.addEventListener('input',event => {
    const input = event.target;
    if (input.matches('[data-saved-search]')) updateSearch(input);
    else if (input.form?.dataset.savedForm === 'create') saveName = input.value;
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
      });
    } else if (editor) {
      captureEditor(form);
      const {id,name,version} = editor;
      const items = Object.fromEntries(Object.entries(editor.items).map(([key,value]) => [key,Number(value)]));
      void mutate(async () => {
        const {basket} = await savedBasketRequest('/' + id,'PATCH',{name,items,version});
        upsertItem(basket);
        resetEditor();
        message = ui('השינויים נשמרו.','Changes saved.');
      },() => focusAction('edit',id));
    }
  });

  panel.addEventListener('click',event => {
    const control = event.target.closest('[data-saved-action]');
    if (!control || busy) return;
    const {savedAction:action,savedId:id} = control.dataset;
    const item = state?.baskets?.find(row => row.id === id);
    if (action === 'refresh') {void mutate(refresh);return;}
    if (action === 'sign-in') {
      void mutate(async () => {
        const {url} = await savedBasketRequest('/auth/start','POST',{
          english:isEnglish(),returnTo:account?'account':'saved-baskets'
        });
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
      },() => focusAction('sign-in'));
      return;
    }
    if (action === 'edit' && item) {
      resetEditor();
      pending = null;
      editor = {...item,items:{...item.items}};
      render();
      panel.querySelector('#saved-editor-name')?.focus();
      return;
    }
    if (action === 'edit-cancel') {
      resetEditor();
      render();
      focusAction('edit',id);
      return;
    }
    if (editor && (action === 'add-product' || action === 'remove-product')) {
      const form = control.closest('[data-saved-form="edit"]');
      captureEditor(form);
      if (action === 'remove-product') delete editor.items[id];
      else if (Object.keys(editor.items).length >= 80) {
        message = ui('אפשר לשמור עד 80 מוצרים שונים בסל.','You can save up to 80 distinct products in a basket.');
        render();
        panel.querySelector('[data-saved-search]')?.focus();
        return;
      } else editor.items[id] = 1;
      render();
      panel.querySelector('[data-saved-search]')?.focus();
      return;
    }
    if (action === 'compare' && item && Object.keys(item.items).length) {compareBasket?.(item);return;}
    if (action === 'open' && item) {
      const current = currentItems();
      if (!current.length || (current.length === Object.keys(item.items).length && current.every(([key,n]) => item.items[key] === n))) {
        loadBasket(item.items);
        return;
      }
    }
    if (((action === 'open' || action === 'remove') && item) || action === 'delete-account') {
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
    if (operation === 'open' && item) {loadBasket(item.items);return;}
    if (operation === 'remove' && item) {
      void mutate(async () => {
        await savedBasketRequest('/' + item.id,'DELETE',{version});
        state.baskets = state.baskets.filter(row => row.id !== item.id);
        message = ui('הסל נמחק.','Basket deleted.');
      },() => panel.querySelector('#new-saved-basket-name')?.focus());
    } else if (operation === 'delete-account') {
      void mutate(async () => {
        await savedBasketRequest('/auth/account','DELETE');
        state = {enabled:true,signedIn:false};
        message = ui('החשבון והסלים השמורים נמחקו.','The account and saved baskets were deleted.');
      },() => focusAction('sign-in'));
    }
  });
  void mutate(refresh);
}
