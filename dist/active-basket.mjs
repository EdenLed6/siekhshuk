const sameItems = (left,right) => Object.keys(left).length === Object.keys(right).length &&
  Object.entries(left).every(([id,n]) => right[id] === n);

// One queue per opened basket. A late response can never write to a new selection.
export function activeBasket({request,persist,changed=()=>{},now=Date.now}) {
  let current = null, detached='temporary';

  function publish(state,status) {
    if (current !== state) return;
    state.status = status;
    const {id,version,items,dirty} = state;
    persist({id,version,items,dirty,...(state.retryAt>now()?{retryAt:state.retryAt}:{})});
    changed(status);
  }
  function detach(reason='temporary') {
    if (!current && detached===reason) return;
    detached=reason;
    const previous=current;
    current = null;
    persist(null,previous);
    changed(reason);
  }
  function open({id,name,version,items}) {
    current = {id,name,version,items:{...items},dirty:false};
    publish(current,'saved');
  }
  function reconcile(rows) {
    const state=current;
    if (!state) return;
    const remote=rows.find(row=>row.id===state.id);
    if (!remote) {detach('missing');return;}
    if (state.version > remote.version || state.writing) return;
    state.name=remote.name;
    if (state.dirty && !sameItems(state.items,remote.items)) {
      if (remote.version!==state.version) publish(state,'conflict');
      else if(state.retryAt>now())publish(state,'limited');
      return;
    }
    open(remote);
  }
  async function write(state) {
    while (current===state && state.dirty) {
      const {items,version,id}=state;
      publish(state,'saving');
      try {
        const {basket}=await request('/'+id,'PATCH',{version,items});
        if (current!==state) return false;
        if (basket.id!==id || basket.version!==version+1 || !sameItems(items,basket.items)) throw Error('Unexpected basket response');
        state.version=basket.version;
        state.name=basket.name;
        state.dirty=!sameItems(state.items,basket.items);
        if (!state.dirty) publish(state,'saved');
      } catch (error) {
        if (current!==state) return false;
        if (error.status===401 || error.status===404) detach(error.status===401?'signed-out':'missing');
        else if(error.status===429){
          state.retryAt=now()+(error.retryIn||60000);
          publish(state,'limited');
        }
        else publish(state,error.status===409?'conflict':'offline');
        return false;
      }
    }
    return current===state;
  }
  async function flush() {
    const state=current;
    if (!state) return true;
    if (state.loading) await state.loading;
    if (current!==state) return !current || !current.dirty;
    if (state.status==='conflict'||state.retryAt>now()) return false;
    if (!state.dirty) return true;
    if (!state.writing) state.writing=write(state).finally(()=>{state.writing=null;});
    return state.writing;
  }
  function edit(items) {
    if (!current) return;
    current.items={...items};
    current.dirty=true;
    const conflict=current.status==='conflict';
    publish(current,conflict?'conflict':current.retryAt>now()?'limited':'saving');
    if (!conflict) void flush();
  }
  async function restore(saved) {
    if (!saved || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(saved.id) ||
        !Number.isSafeInteger(saved.version) || saved.version<1 || !saved.items || typeof saved.items!=='object' ||
        Array.isArray(saved.items) || typeof saved.dirty!=='boolean') return;
    const {id,version,items,dirty}=saved;
    const state=current={id,version,items,dirty,status:'loading',retryAt:Number.isSafeInteger(saved.retryAt)?saved.retryAt:0};
    changed('loading');
    state.loading=request().then(result=>{
      if(current!==state)return;
      if(result.signedIn===false)detach('signed-out');
      else if(result.signedIn)reconcile(result.baskets);
      else publish(state,'offline');
    }).catch(()=>{
      if (current===state) publish(state,'offline');
    });
    await state.loading;
    if (current===state && state.dirty && state.status!=='offline') await flush();
  }
  return {open,edit,flush,restore,reconcile,detach,
    get status(){return current?.status??detached;},
    get retryAt(){return current?.retryAt||0;},
    get id(){return current?.id??null;},
    get items(){return current?.items;},
    get name(){return current?.name;}
  };
}
