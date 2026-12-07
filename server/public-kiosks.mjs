import directory from '../dist/data/local-kiosks.json' with {type:'json'};

// Direct menu price redistribution is paused until permission and freshness
// criteria are reviewed. Preserve business discovery, not copied menu items.
export function publicKiosks(config=directory){
  return {...config,stores:config.stores.map(store=>{
    if(store.status==='menu'||store.items?.length){
      return {...store,status:'menu-permission-review',items:[],
        note:'קישור לתפריט העסק; מחירי התפריט אינם מוצגים עד לבירור הרשאה.'};
    }
    return {...store,items:[]};
  })};
}
