// Avoid a second Worker request when the current prices arrive promptly.
export async function progressivePrices({live,snapshot,current,preview}) {
  let pending,finished=false;
  const controller=new AbortController();
  const load=()=>{
    if(finished||!current())return;
    pending??=(async()=>{
      const timeout=setTimeout(()=>controller.abort(),3500);
      try {
        const data=await snapshot(controller.signal);
        if(finished||!current()||data?.dataMode!=='snapshot'||!Array.isArray(data.results))return false;
        return preview(data);
      }catch {return false;} // The ordinary live request still handles errors and retries.
      finally {clearTimeout(timeout);}
    })();
    return pending;
  };
  const timer=setTimeout(load,180);
  try {
    return {data:await live()};
  }catch(error){
    if(await load())return {savedOnly:true};
    throw error;
  }finally{
    finished=true;
    clearTimeout(timer);
    controller.abort();
  }
}
