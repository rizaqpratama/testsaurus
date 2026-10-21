import { exchangeApiKey } from 'cursor-opencode-provider/auth';
import { fetchModels } from 'cursor-opencode-provider/models';
import { classifyProviderError } from './provider-failure.mjs';
import { checkDeepSeekModel, checkOpenCodeFreeModel } from './deepseek.mjs';

const [provider,model] = process.argv.slice(2);
try {
  const auth = JSON.parse(process.env.OPENCODE_AUTH_CONTENT ?? '{}')[provider]
    ?? {key:process.env[{cursor:'CURSOR_API_KEY',google:'GEMINI_API_KEY',deepseek:'DEEPSEEK_API_KEY'}[provider]]};
  if (provider === 'opencode') {console.log(JSON.stringify(await checkOpenCodeFreeModel(model)));process.exit(0);}
  if (!auth?.key) throw Object.assign(new Error('Missing credential'),{statusCode:401});
  let available, supportsImages;
  if (provider === 'cursor') {
    const { accessToken } = await exchangeApiKey(auth.key);
    const entry=(await fetchModels(accessToken,{ timeoutMs:30_000 })).find(entry=>entry.id===model);
    supportsImages = entry?.supportsImages === true;
    available = Boolean(entry && entry.supportsAgent!==false && entry.supportsNonMaxMode!==false
      && (!entry.variants.length || entry.variants.some(variant=>!variant.isMaxMode && !variant.parameterValues.some(parameter=>parameter.id==='fast'&&parameter.value==='true'))));
  } else if (provider === 'deepseek') {
    const result = await checkDeepSeekModel(auth.key, model);
    console.log(JSON.stringify(result)); process.exit(0);
  } else if (provider === 'google') {
    if (model==='--list-models') {
      const models=[];let token;
      do {
        const url=new URL('https://generativelanguage.googleapis.com/v1beta/models');
        if(token)url.searchParams.set('pageToken',token);
        const response=await fetch(url,{headers:{'x-goog-api-key':auth.key},signal:AbortSignal.timeout(30_000)});
        if(!response.ok)throw Object.assign(new Error('Model lookup failed'),{statusCode:response.status});
        const data=await response.json();
        for(const entry of data.models ?? []) if(entry.supportedGenerationMethods?.includes('generateContent')) {
          models.push({id:entry.name?.replace(/^models\//,''),inputTokenLimit:entry.inputTokenLimit,outputTokenLimit:entry.outputTokenLimit});
        }
        token=data.nextPageToken;
      } while(token);
      console.log(JSON.stringify({models}));process.exit(0);
    }
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`,
      { headers:{'x-goog-api-key':auth.key},signal:AbortSignal.timeout(30_000) });
    if (!response.ok) throw Object.assign(new Error('Model access failed'),{statusCode:response.status});
    const data=await response.json(); available=data.supportedGenerationMethods?.includes('generateContent')===true;
  } else throw new Error('Unsupported provider');
  console.log(JSON.stringify({ available, ...(provider==='cursor'?{supportsImages}:{}), ...(available ? {} : {kind:'model'}) }));
} catch(error) {
  const failure=classifyProviderError(error);
  console.log(JSON.stringify({ available:false,kind:failure.kind }));
}
