// Cloudflare Pages: only the four public live data endpoints use KV.
// Static research pages and every other asset retain the original Pages behavior.
const dataPaths=new Map([
 ['/data/liveNews.json',['liveNews',null]],['/data/liveNews.js',['liveNews','ATLAS_LIVE_NEWS']],
 ['/data/liveEvents.json',['liveEvents',null]],['/data/liveEvents.js',['liveEvents','ATLAS_LIVE_EVENTS']],
 ['/data/indicators.json',['indicators',null]],['/data/indicators.js',['indicators','ATLAS_INDICATORS']]
]);
function response(body,type,head){return new Response(head?null:body,{headers:{'content-type':type,'cache-control':'no-store','x-robots-tag':'noindex','x-content-type-options':'nosniff','access-control-allow-origin':'*'}});}

const historyIndicators=new Set(['SP.POP.TOTL','NY.GDP.MKTP.CD','NY.GDP.PCAP.CD','FP.CPI.TOTL.ZG','SL.UEM.TOTL.ZS','SP.DYN.LE00.IN']);
async function history(request,url,head){
 const country=url.searchParams.get('country')||'',compare=url.searchParams.get('compare')||'',third=url.searchParams.get('third')||'',fourth=url.searchParams.get('fourth')||'',indicator=url.searchParams.get('indicator')||'',years=Number(url.searchParams.get('years'));
 const codes=[country,compare,third,fourth].filter(Boolean);
 if(!/^[A-Z]{3}$/.test(country)||codes.some(c=>!/^[A-Z]{3}$/.test(c)||c==='ALL')||new Set(codes).size!==codes.length||!historyIndicators.has(indicator)||![5,10,20].includes(years))return new Response('Invalid parameters',{status:400});
 const end=new Date().getUTCFullYear(),start=end-years+1;
 const source='https://api.worldbank.org/v2/country/'+codes.join(';')+'/indicator/'+indicator+'?format=json&date='+start+':'+end+'&per_page=100';
 const cacheKey=new Request(url.origin+'/data/history.json?'+new URLSearchParams({country,compare,third,fourth,indicator,years:String(years),end:String(end)}));
 try{
  const cached=await caches.default.match(cacheKey);if(cached)return head?new Response(null,{headers:cached.headers}):cached;
  const r=await fetch(source,{signal:AbortSignal.timeout(14000),cf:{cacheTtl:21600,cacheEverything:true}});if(!r.ok)throw Error('Upstream HTTP');
  const d=await r.json();if(!Array.isArray(d[1])||Number(d[0]?.pages)>1)throw Error('Invalid upstream data');
  const rows=d[1].filter(x=>codes.includes(x.countryiso3code)&&x.indicator?.id===indicator&&Number.isFinite(x.value)&&/^\d{4}$/.test(x.date)&&Number(x.date)>=start&&Number(x.date)<=end).map(x=>({country:x.countryiso3code,year:Number(x.date),value:x.value}));
  const res=new Response(JSON.stringify({rows,source,checked_at:new Date().toISOString()}),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'public, max-age=21600','x-robots-tag':'noindex','x-content-type-options':'nosniff'}});
  try{await caches.default.put(cacheKey,res.clone());}catch{}
  return head?new Response(null,{headers:res.headers}):res;
 }catch{return new Response(JSON.stringify({error:'World Bank source unavailable'}),{status:503,headers:{'content-type':'application/json','cache-control':'no-store','x-robots-tag':'noindex'}});}
}

export default {
 async fetch(request,env){
  const url=new URL(request.url),head=request.method==='HEAD';
  if(url.pathname==='/data/history.json'&&(request.method==='GET'||head))return history(request,url,head);
  if(url.pathname==='/research-studio.html'&&(request.method==='GET'||head))return new Response(head?null:'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, follow"><title>Diplomatic Atlas</title></head><body><main><h1>Diplomatic Atlas</h1><p>This section is temporarily unavailable.</p><p><a href="/">Return to Diplomatic Atlas</a></p></main></body></html>',{status:410,headers:{'content-type':'text/html; charset=utf-8','x-robots-tag':'noindex, follow','cache-control':'no-store'}});
  if((request.method!=='GET'&&!head)||(!dataPaths.has(url.pathname)&&url.pathname!=='/refresh-status.json'&&url.pathname!=='/data/shared-live.js'&&url.pathname!=='/data/research-live.json'))return env.ASSETS.fetch(request);
  try{
   const state=await env.ATLAS_LIVE.get('snapshot','json');
   if(!state)throw new Error('KV snapshot unavailable');
   if(url.pathname==='/data/research-live.json')return response(JSON.stringify(state.research||{}),'application/json; charset=utf-8',head);
   if(url.pathname==='/data/shared-live.js'){
    const globals={liveNews:'ATLAS_LIVE_NEWS',liveEvents:'ATLAS_LIVE_EVENTS',indicators:'ATLAS_INDICATORS'};
    const script=Object.entries(globals).filter(([key])=>state[key]).map(([key,name])=>'window.'+name+' = '+JSON.stringify(state[key]).replace(/</g,'\\u003c')+';\n').join('');
    return response(script,'application/javascript; charset=utf-8',head);
   }
   if(url.pathname==='/refresh-status.json'){
    const staticUrl=new URL('/refresh-status.json',request.url);
    const baseResponse=await env.ASSETS.fetch(new Request(staticUrl));
    const base=baseResponse.ok?await baseResponse.json():{};
    const sources={};
    for(const name of ['liveNews','liveEvents','indicators']){
      const data=state[name];if(data)sources[name]={updated_at:data.updated_at||null,status:data.status||null,count:Array.isArray(data.items)?data.items.length:Object.keys(data.countries||{}).length};
      else if(base.sources?.[name])sources[name]=base.sources[name];
    }
    const material=JSON.stringify([base.fingerprint,...Object.entries(state.research||{}).map(([k,v])=>[k,v.updated_at,v.status,v.items?.length]),...Object.entries(sources).map(([k,v])=>[k,v.updated_at,v.count,v.status])]);
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(material));
    const fingerprint=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
    return response(JSON.stringify({...base,trigger:'cloudflare-cron',fingerprint,sources,checked_at:state.checked_at||null,failed_sources:state.failed_sources||[],research:Object.fromEntries(Object.entries(state.research||{}).map(([k,v])=>[k,{status:v.status,checked_at:v.checked_at,count:v.items?.length||0}]))}), 'application/json; charset=utf-8',head);
   }
   const [key,globalName]=dataPaths.get(url.pathname),data=state[key];if(!data)throw new Error('Missing data');
   const json=JSON.stringify(data);
   return globalName?response('window.'+globalName+' = '+json.replace(/</g,'\\u003c')+';\n','application/javascript; charset=utf-8',head):response(json,'application/json; charset=utf-8',head);
  }catch(err){console.warn('Live data fallback',String(err));return env.ASSETS.fetch(request);}
 }
};
