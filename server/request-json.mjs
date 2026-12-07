// Bound incoming JSON by UTF-8 bytes before parsing, including requests without Content-Length.
export class BodyTooLarge extends Error {}
export async function readBoundedJSON(request,limit){
  const length=request.headers.get('content-length');
  if(length!==null && /^\d+$/.test(length) && Number(length)>limit){
    if(request.body)await request.body.cancel().catch(()=>{});
    throw new BodyTooLarge('Request body too large');
  }
  if(!request.body)throw new SyntaxError('Missing JSON');
  const reader=request.body.getReader();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let count=0,text='';
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      count+=value.byteLength;
      if(count>limit)throw new BodyTooLarge('Request body too large');
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  }catch(error){
    await reader.cancel().catch(()=>{});
    throw error;
  }finally{reader.releaseLock();}
}
