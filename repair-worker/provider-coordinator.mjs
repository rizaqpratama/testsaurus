/** Trusted pool-wide admission and cooldowns; no credentials or model text. */
export function createProviderCoordinator({limits,cooldownMs=60_000,now=Date.now}) {
  const active=new Map(),waiting=[],cooldowns=new Map();
  const key=(slot,id)=>`${slot}:${id}`;
  function answer(request,result){request.reply({type:'provider.permit',id:request.id,...result});}
  function drain() {
    for(let i=0;i<waiting.length;) {
      const request=waiting[i],until=cooldowns.get(request.provider);
      if(until && until.deadline>now()) {
        waiting.splice(i,1);answer(request,{failure:{kind:until.kind,retryAfterMs:until.deadline-now()}});continue;
      }
      const count=[...active.values()].filter(value=>value.provider===request.provider).length;
      if(count>=limits[request.provider]){i++;continue;}
      waiting.splice(i,1);active.set(key(request.slot,request.id),request);answer(request,{granted:true});
    }
  }
  return {
    request(slot,message,reply) {
      if(!['cursor','google','deepseek','opencode'].includes(message.provider)||!Number.isSafeInteger(limits[message.provider])||limits[message.provider]<1||typeof message.id!=='string'||message.id.length>100)return;
      if(active.has(key(slot,message.id))||waiting.some(item=>key(item.slot,item.id)===key(slot,message.id)))return;
      waiting.push({slot,id:message.id,provider:message.provider,reply});drain();
    },
    release(slot,message) {
      const request=active.get(key(slot,message.id));
      active.delete(key(slot,message.id));
      if(request && ['quota','rate_limit'].includes(message.failure?.kind)) {
        const delay=Number.isSafeInteger(message.failure.retryAfterMs)?Math.min(300_000,Math.max(0,message.failure.retryAfterMs)):0;
        cooldowns.set(request.provider,{kind:message.failure.kind,deadline:now()+Math.max(cooldownMs,delay)});
      }
      const index=waiting.findIndex(item=>key(item.slot,item.id)===key(slot,message.id));if(index>=0)waiting.splice(index,1);
      drain();
    },
    drop(slot) {
      for(const [id,request] of active)if(request.slot===slot)active.delete(id);
      for(let i=waiting.length-1;i>=0;i--)if(waiting[i].slot===slot)waiting.splice(i,1);
      drain();
    },
  };
}
