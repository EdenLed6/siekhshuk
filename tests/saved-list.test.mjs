import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import test from 'node:test';
import {connectSavedBaskets} from '../dist/saved-baskets.mjs';

const row = {id:'id-1',name:'Weekend',items:{},description:'Home',tag:'Family',version:2};
async function mount(t,options = {}) {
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
    return Response.json(method==='GET' ? {enabled:true,signedIn:true,baskets:[row]}
      : {basket:{...row,...data,version:3}});
  };
  connectSavedBaskets(panel,{
    ui:(_,en)=>en,isEnglish:()=>true,escapeHtml:String,getBasket:()=>({old:1}),
    loadBasket:item=>opened.push(item),onSavedChange:item=>changed.push(item),...options
  });
  await setImmediate();
  return {panel,requests,opened,changed,
    async click(savedAction) {
      events.click({target:{closest:()=>({dataset:{savedAction,savedId:row.id}})}});
      await setImmediate();
    },
    async submit(savedForm,values) {
      const form = {dataset:{savedForm},elements:{namedItem:name=>({value:values[name]})}};
      events.submit({target:{closest:()=>form},preventDefault(){}});
      await setImmediate();
    }
  };
}

test('opening a saved empty basket replaces a full active basket in one action',async t=>{
  const view = await mount(t,{getActiveId:()=>row.id});
  assert.doesNotMatch(view.panel.innerHTML,/data-saved-create="active"/);
  await view.click('open');
  assert.deepEqual(view.opened,[row]);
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
  await view.submit('create',{name:'Weekend'});
  assert.deepEqual(view.opened,[{...row,version:3}]);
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
