export type Draft={to:string;subject:string;text:string;reply?:{threadId:string;messageId:string}};
const address=/^[A-Za-z0-9_+.'%-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const idPattern=/^<[^<>\s\x00-\x1f\x7f]+@[^<>\s\x00-\x1f\x7f]+>$/;
export function replyAddress(value:string){
  const candidate=value.match(/^[^<>]*<([^<>]+)>\s*$/)?.[1]||value.trim();
  return address.test(candidate)?candidate:'';
}
function encode(text:string){
  const bytes=new TextEncoder().encode(text);
  let result='';
  for(let i=0;i<bytes.length;i+=8192)result+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(result);
}
export function buildMessage(from:string,{to,subject,text,reply}:Draft){
  if(!address.test(from)||!address.test(to)||to.length>254||!text.trim()||text.length>100000||
    !subject.trim()||subject.length>250||/[\x00-\x1f\x7f]/.test(subject))return null;
  const chunks=Array.from(subject);
  const words=[];
  while(chunks.length)words.push('=?UTF-8?B?'+encode(chunks.splice(0,10).join(''))+'?=');
  const headers=['From: '+from,'To: '+to,'Subject: '+words.join('\r\n ')];
  if(reply){
    if(!idPattern.test(reply.messageId)||reply.messageId.length>900||!/^[-\w]+$/.test(reply.threadId))return null;
    headers.push('In-Reply-To: '+reply.messageId,'References: '+reply.messageId);
  }
  const body=encode(text.replace(/\r?\n/g,'\r\n')).match(/.{1,76}/g)?.join('\r\n');
  const mime=[...headers,'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64','',body].join('\r\n');
  return {raw:encode(mime).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,''),threadId:reply?.threadId};
}
