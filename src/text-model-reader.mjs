/** Optional adapter for a caller-chosen chat-completions endpoint with JSON object output. */
export function createReader({url,model,token,request=fetch}){
  if(!url||!model)throw new Error('请设置完整请求地址和模型名称');
  const endpoint=new URL(url);
  const local=['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if(endpoint.protocol!=='https:'&&!(local&&endpoint.protocol==='http:'))throw new Error('远程读解服务须使用 HTTPS');
  return async ({transcript,instructions})=>{
    const headers={'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    const result=await request(endpoint,{
      method:'POST',headers,signal:AbortSignal.timeout(90_000),
      body:JSON.stringify({model,messages:[{role:'system',content:instructions},
        {role:'user',content:JSON.stringify({transcript})}],response_format:{type:'json_object'}})
    });
    if(!result.ok)throw new Error('全文读解服务返回 HTTP '+result.status);
    const body=await result.json();
    const raw=body.choices?.[0]?.message?.content;
    if(typeof raw!=='string')throw new Error('全文读解服务未返回 JSON 文本');
    return JSON.parse(raw);
  };
}
export function interpretText(input){
  const reader=createReader({url:process.env.TEXT_MUSIC_CHAT_URL,model:process.env.TEXT_MUSIC_MODEL,
    token:process.env.TEXT_MUSIC_CHAT_TOKEN});
  return reader(input);
}
