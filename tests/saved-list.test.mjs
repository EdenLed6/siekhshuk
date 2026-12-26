import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import test from 'node:test';
import {connectSavedBaskets} from '../dist/saved-baskets.mjs';
import * as privacy from '../dist/privacy.mjs';

const row = {id:'id-1',name:'Weekend',items:{},description:'Home',tag:'Family',version:2};
async function mount(t,options = {},inventory = {enabled:true,signedIn:true,baskets:[row]}) {
  const events = {}, requests = [], opened = [], changed = [];
  const panel = {
    isConnected:true,querySelectorAll:()=>[],querySelector:()=>null,
    addEventListener(type,cb){events[type]=cb;}
  };
  const original = globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch = async (path,{method,body}) => {
    const data = body && JSON.parse(body);
    requests.push({path,method,data});
    return Response.json(method==='GET' ? inventory
      : {basket:{...row,...data,version:method==='POST'?1:3}});
  };
  connectSavedBaskets(panel,{
    ui:(_,en)=>en,isEnglish:()=>true,escapeHtml:String,getBasket:()=>({old:1}),
    loadBasket:item=>opened.push(item),onSavedChange:item=>changed.push(item),...options
  });
  await setImmediate();
  return {panel,requests,opened,changed,
    async click(savedAction,savedId=row.id) {
      events.click({target:{closest:()=>({dataset:{savedAction,savedId}})}});
      await setImmediate();
    },
    async submit(savedForm,values) {
      const form = {dataset:{savedForm},elements:{namedItem:name=>({value:values[name]})}};
      events.submit({target:{closest:()=>form},preventDefault(){}});
      await setImmediate();
    }
  };
}

test('optional Google sign-in explains storage and exposes localized rights before either login button',async t=>{
  for (const en of [false,true]) for (const view of ['account','saved']) {
    const {panel,requests}=await mount(t,{view,isEnglish:()=>en,ui:(he,english)=>en?english:he},
      {enabled:true,signedIn:false});
    const [notice,button]=panel.innerHTML.split('data-saved-action="sign-in"');
    assert.ok(button);
    for(const word of ['Google','Cloudflare',en?'optional':'רשות',en?'identifier':'מזהה',
      en?'access and correction':'עיון ותיקון',en?'href="/en/privacy/"':'href="/privacy/"']) {
      assert.ok(notice.includes(word),word);
    }
    assert.deepEqual(requests.map(r=>r.method),['GET']);
  }
});

test('new basket metadata fields disclose cloud storage and link to privacy before saving',async t=>{
  const {panel,click}=await mount(t);
  const checkForm=kind=>{
    const form=panel.innerHTML.split('data-saved-form="'+kind+'"')[1]?.split('</form>')[0];
    assert.ok(form?.includes('Cloudflare') && form.includes('href="/en/privacy/"'),kind);
  };
  await click('create-active','');
  checkForm('create');
  await click('create-cancel','');
  await click('edit');
  checkForm('edit');
});

test('opening a saved empty basket replaces a full active basket in one action',async t=>{
  const view = await mount(t,{getActiveId:()=>row.id});
  assert.doesNotMatch(view.panel.innerHTML,/data-saved-create="active"/);
  await view.click('open');
  assert.deepEqual(view.opened,[row]);
});

test('shared-device sign-out confirms loss of local changes without deleting cloud baskets',async t=>{
  const calls=[];
  const v=await mount(t,{view:'account',onSignOut:()=>calls.push('out'),clearDevice:()=>calls.push('clear')});
  assert.match(v.panel.innerHTML,/data-saved-action="logout-clear"/);
  await v.click('logout-clear','');
  assert.match(v.panel.innerHTML,/unsynced/i);
  await v.click('cancel','');
  assert.equal(v.requests.length,1);
  assert.deepEqual(calls,[]);
  await v.click('logout-clear','');
  await v.click('confirm','');
  assert.deepEqual(v.requests.slice(1).map(x=>[x.path,x.method]),[['/api/saved-baskets/auth/logout','POST']]);
  assert.deepEqual(calls,['out','clear']);
});

test('regular sign-out preserves shopping data and confirmed account deletion clears it',async t=>{
  let cleared=0;
  const options={view:'account',clearDevice:()=>{cleared++;}};
  const regular=await mount(t,options);
  await regular.click('logout','');
  assert.equal(cleared,0);
  const del=await mount(t,options);
  await del.click('delete-account','');
  assert.equal(cleared,0);
  await del.click('confirm','');
  assert.equal(cleared,1);
  assert.equal(del.requests.at(-1).method,'DELETE');
});

test('failed account action never discards the local copy',async t=>{
  let cleared=0;
  const v=await mount(t,{view:'account',clearDevice:()=>{cleared++;}});
  globalThis.fetch=async()=>Response.json({error:'unavailable'},{status:503});
  await v.click('logout-clear','');
  await v.click('confirm','');
  assert.equal(cleared,0);
  assert.match(v.panel.innerHTML,/did not finish/);
});

test('login rate limit gives actionable feedback without retrying',async t=>{
  const v=await mount(t,{view:'account'});
  await v.click('logout','');
  let count=0;
  globalThis.fetch=async()=>{count++;return Response.json({error:'rate_limit'},{status:429});};
  await v.click('sign-in','');
  assert.match(v.panel.innerHTML,/minute/);
  assert.equal(count,1);
});

test('clearing this site removes only shopping data and invalidates outstanding writes in other tabs',()=>{
  const keys=['sal-katan:area:v1','sal-katan:basket:v1','sal-katan:products:v1','siekhshuk:active-basket:v1'];
  const data=new Map([...keys,'other','siekhshuk:language','siekhshuk:install-offer:v1'].map(k=>[k,'old']));
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const old=privacy.shoppingStorage(()=>storage),tab=privacy.shoppingStorage(()=>storage);
  tab.clear();
  assert.ok(tab.expired()&&old.expired());
  for(const k of keys){
    old.write(k,'stale');
    assert.equal(data.has(k),false);
  }
  for(const k of ['other','siekhshuk:language','siekhshuk:install-offer:v1'])assert.equal(data.get(k),'old');
  privacy.shoppingStorage(()=>storage).write(keys[0],'new');
  assert.equal(data.get(keys[0]),'new');
});

test('editing details never sends a product list or offers quantity controls',async t=>{
  const view = await mount(t);
  await view.click('edit');
  assert.match(view.panel.innerHTML,/id="saved-editor-description"/);
  assert.match(view.panel.innerHTML,/id="saved-editor-tag"/);
  assert.doesNotMatch(view.panel.innerHTML,/data-saved-(search|quantity)/);
  const fields = {name:'Friday',description:'Fresh food',tag:'Fruit'};
  await view.submit('edit',fields);
  assert.deepEqual(view.requests.at(-1),{path:'/api/saved-baskets/id-1',method:'PATCH',data:{...fields,version:2}});
  assert.deepEqual(view.changed,[{...row,...fields,version:3}]);
});

test('creating an empty basket activates the server result with its identity and version',async t=>{
  const view = await mount(t);
  await view.click('create-empty','');
  await view.submit('create',{name:'Weekend'});
  assert.equal(view.requests.length,1);
  assert.match(view.panel.innerHTML,/Save another copy/);
  await view.submit('create',{name:'Weekend'});
  assert.deepEqual(view.opened,[{...row,version:1,requestId:view.requests[1].data.requestId}]);
});

test('unfinished saves block navigation to a different basket and expose recovery',async t=>{
  let flushed = true;
  const view = await mount(t,{beforeAction:async()=>flushed,returnToBasket(){}});
  flushed = false;
  await view.click('open');
  assert.deepEqual(view.opened,[]);
  assert.match(view.panel.innerHTML,/data-saved-action="return-basket"/);
  flushed = true;
  await view.click('refresh');
  await view.click('open');
  assert.deepEqual(view.opened,[row]);
});

test('Enter in the save flow cannot create an empty basket, even without submitter',async t=>{
  const v=await mount(t,{initialIntent:'active'});
  await v.submit('create',{name:'  '});
  assert.equal(v.requests.length,1);
  await v.submit('create',{name:' Buy '});
  assert.deepEqual(v.requests[1].data.items,{old:1});
  assert.equal(v.requests[1].data.name,'Buy');
  assert.ok(v.requests[1].data.requestId);
});
test('unavailable draft storage requires explicit choice before opening empty',async t=>{
  const v=await mount(t,{preserveDraft:()=>false});
  await v.click('open');
  assert.deepEqual(v.opened,[]);
  assert.match(v.panel.innerHTML,/save-switch/);
  await v.click('cancel','');
  assert.deepEqual(v.opened,[]);
  await v.click('open');
  await v.click('discard-switch','');
  assert.deepEqual(v.opened,[row]);
});

test('the tab draft fails closed on wrong session, copy collision and silent write failure',()=>{
  const map=new Map(),d=privacy.tabDrafts(()=>({getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}));
  const items={'swap:sku:milk':2};
  assert.equal(d.preserve('alice',items),true);
  assert.equal(d.preserve('alice',{b:5}),false);
  assert.deepEqual(d.get('alice'),items);
  assert.equal(d.get('bob'),null);assert.equal(d.get('alice'),null);
  assert.equal(d.login('Home',items),true);
  assert.equal(d.resume(items),'Home');assert.equal(d.resume(items),null);
  const silent=privacy.tabDrafts(()=>({getItem:()=>null,setItem(){}}));
  assert.equal(silent.preserve('a',items),false);
});

test('a new page in the same tab reuses the outstanding create only until success',async()=>{
  const map=new Map(),tab=()=>privacy.tabDrafts(()=>({getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}));
  const first=await tab().begin('alice','a');
  assert.equal(await tab().begin('alice','a'),first);
  assert.notEqual(await tab().begin('alice','b'),first);
  const second=await tab().begin('bob','b');
  tab().finish(second);
  assert.notEqual(await tab().begin('bob','b'),second);
  assert.equal(tab().clear(),true);
  assert.equal(map.size,0);
});
test('cleanup never acknowledges a silently rejected local delete',()=>{
  const map=new Map([['sal-katan:basket:v1','old']]);
  const local={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem(){}};
  assert.throws(()=>privacy.shoppingStorage(()=>local).clear());
});
test('account response arriving after leaving the pane does not detach the active basket',async t=>{
  let calls=0;
  await mount(t,{currentPage:()=>false,onSignOut(){calls++;}},{enabled:true,signedIn:false});
  assert.equal(calls,0);
});

test('the current summary must be reconfirmed when contents change under a save form',async t=>{
  const items={a:2};
  const v=await mount(t,{getBasket:()=>items,initialIntent:'active'});
  items.b=1;
  await v.submit('create',{name:'Home'});
  assert.equal(v.requests.length,1);
  await v.submit('create',{name:'Home'});
  assert.deepEqual(v.requests.at(-1).data.items,items);
});
test('an exact name and contents match can be opened without a duplicate create',async t=>{
  const v=await mount(t,{initialIntent:'active'},{enabled:true,signedIn:true,baskets:[{...row,items:{old:1}}]});
  await v.submit('create',{name:row.name});
  assert.equal(v.requests.length,1);
  await v.click('use-existing','');
  assert.equal(v.opened[0].id,row.id);
});
test('reject accidental duplicate submissions during a pending save and keep invalid responses closed',async t=>{
  const v=await mount(t,{initialIntent:'active'});
  const gate=Promise.withResolvers();
  let calls=0;
  globalThis.fetch=async()=>{calls++;await gate.promise;return Response.json({basket:{...row,name:'Home',version:1,items:{different:1}}});};
  await v.submit('create',{name:'Home'});
  await v.submit('create',{name:'Home'});
  gate.resolve();await setImmediate();
  assert.equal(calls,1);assert.deepEqual(v.opened,[]);
  assert.match(v.panel.innerHTML,/value="Home"/);
});

test('Enter after asking to delete a basket defaults to cancel and returns to the next row only after confirmation',async t=>{
  const other={...row,id:'id-2'};
  const v=await mount(t,{}, {enabled:true,signedIn:true,baskets:[row,other]});
  let focused;
  const controls=[['cancel',''],['confirm',row.id],['open',row.id],['open',other.id]].map(([savedAction,savedId])=>({
    dataset:{savedAction,savedId},closest:()=>null,focus:()=>{focused=[savedAction,savedId];}
  }));
  v.panel.querySelectorAll=selector=>selector.includes('saved-action')?controls:[];
  await v.click('remove');
  assert.deepEqual(focused,['cancel','']);
  await v.click('confirm');
  assert.deepEqual(focused,['open',other.id]);
});
