import {randomUUID} from 'node:crypto';

const pending=new Map();
process.on('message',message=>{
  if(message?.type!=='provider.permit')return;
  pending.get(message.id)?.(message);
});
process.on('disconnect',()=>{for(const answer of [...pending.values()])answer({disconnected:true});});
export async function acquireProviderPermit(provider,budgetMs) {
  if(!process.send)return {release(){}};
  const id=randomUUID();
  const response=await new Promise((resolve,reject)=>{
    const finish=message=>{clearTimeout(timer);pending.delete(id);resolve(message);};
    const timer=setTimeout(()=>{pending.delete(id);if(process.connected)process.send({type:'provider.release',id});reject(new Error('Provider capacity wait exceeded the investigation budget'));},Math.max(1,budgetMs));
    pending.set(id,finish);
    if(!process.connected){finish({disconnected:true});return;}
    process.send({type:'provider.acquire',id,provider},error=>{if(error)finish({disconnected:true});});
  });
  if(response.disconnected)throw new Error('Worker pool disconnected; investigation stopped');
  let released=false;
  return {failure:response.failure,release(failure){
    if(released)return;released=true;
    if(response.granted && process.connected)process.send({type:'provider.release',id,failure:failure?{kind:failure.kind,retryAfterMs:failure.retryAfterMs}:undefined});
  }};
}
