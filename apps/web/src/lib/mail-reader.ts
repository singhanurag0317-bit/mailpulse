import sanitize from 'sanitize-html';
import { decodeHTMLStrict } from 'entities';

// Newsletter preheaders are often padded with hundreds of invisible entities.
function unpad(value: string) {
  return value.replace(/[\u034f\u200b\u2060\ufeff]/g, '').replace(/[\u2007\u00a0]/g, ' ');
}
export function previewText(value: string) {
  return unpad(decodeHTMLStrict(value)).replace(/&(?:#(?:x[\da-f]*|\d*)|nbsp?)$/i,'').replace(/\s+/g, ' ').trim();
}

export function htmlText(html: string) {
  const stripped = sanitize(html.replace(/<(?:br\b[^>]*|\/(?:p|div|tr|h[1-6]|li|section))>/gi, '\n')
    .replace(/<\/t[dh]>/gi,' '), { allowedTags: [], allowedAttributes: {}, nonTextTags: ['head','title','style','script','textarea','noscript','template'] });
  return unpad(decodeHTMLStrict(stripped)).replace(/[^\S\n]+/g,' ').replace(/ *\n[ \n]*/g,'\n').trim();
}

const styles = Object.fromEntries([
  'color','background-color','font-family','font-weight','font-size','font-style','line-height',
  'text-align','text-decoration','letter-spacing','vertical-align','border-collapse','border-spacing',
  'padding','margin','border','border-radius','border-color','border-width','border-style',
  ...['left','right','top','bottom'].flatMap(side=>['margin-'+side,'padding-'+side,'border-'+side]),
  'width','max-width','height','display','white-space','visibility','overflow','opacity'
].map(name=>[name,[/^[\w\s.,%#"'()-]+$/]]));
const safeUrl = (url = '', image = false) => {
  if (/[\s\\\u0000-\u001f]/.test(url)) return '';
  if (!image && /^mailto:[^?@]+@/i.test(url)) return url;
  if (!(image ? /^https:\/\//i : /^https?:\/\//i).test(url)) return '';
  try {
    const parsed = new URL(url);
    return parsed.username || parsed.password ? '' : parsed.href;
  } catch { return ''; }
};
const escapeText = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function plainMarkup(text: string) {
  return '<pre>' + escapeText(text).replace(/(?:https?:\/\/|mailto:)(?:(?!&(?:lt|gt|quot);)[^\s])+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, value=>{
    const label = value.replace(/[.,;:!?)\]]+$/, '');
    const href = /^(https?:|mailto:)/i.test(label) ? label : 'mailto:'+label;
    return '<a href="'+href+'">'+label+'</a>'+value.slice(label.length);
  }) + '</pre>';
}

// Work only on the sanitizer's serialized tags. Never insert decoded sender text as HTML.
// Keep linked logos actionable even when the reader blocks image requests.
function imagePlaceholders(content: string) {
  return content.replace(/<img\b[^>]*>/gi, tag => {
    const attr = (key: string) => decodeHTMLStrict(tag.match(new RegExp(' '+key+'="([^"]*)"', 'i'))?.[1] ?? '');
    const alt = attr('alt').trim().replace(/\s+/g, ' ').slice(0,160);
    const size = ['width','height'].map(key=>parseInt(attr(key),10));
    if (size.some(n=>n<=1)) return '';
    const remote = /^https:\/\//i.test(attr('src'));
    const label = alt.split(/, +\d/)[0] || 'View link';
    const compact = size[0] >= 40 && size[0] <= 80 && size[1] === size[0] && label.length > 6;
    const name = compact ? Array.from(label)[0].toUpperCase() : label;
    const kind = compact ? ' logo' : !alt ? ' empty' : '';
    const fallback = '<span class="image-label'+kind+'" aria-label="'+escapeText(label)+'" title="'+escapeText(alt)+'">'+escapeText(name)+'</span>';
    return remote ? '<span class="email-image">'+tag+'</span>'+fallback : fallback;
  });
}

// Only this server-generated document may enter the sandboxed readers.
export function readerDocument(html: string | undefined, text: string) {
  const filter = (input: string) => sanitize(input, {
    allowedTags: ['a','img','div','span','p','br','hr','center','section','article','header','footer',
      'b','strong','i','em','u','s','del','small','big','sub','sup','font','blockquote','pre','code',
      'ul','ol','li','h1','h2','h3','h4','h5','h6','table','thead','tbody','tfoot','tr','th','td','caption'],
    nonTextTags: ['head','title','style','script','textarea','noscript','template','iframe','object','svg','math'],
    allowedAttributes: {
      '*': ['style','dir','align','valign','bgcolor','width','height','title'],
      a: ['href','target','rel'], img: ['src','alt'], font: ['color','face','size'],
      table: ['border','cellpadding','cellspacing'], td: ['rowspan','colspan'], th: ['rowspan','colspan']
    },
    allowedSchemes: ['http','https','mailto'], allowProtocolRelative:false,
    allowedStyles: {'*': styles},
    transformTags: {
      a: (tagName,a)=>({tagName,attribs:{...a,href:safeUrl(a.href),target:'_blank',rel:'noopener noreferrer'}}),
      img: (tagName,a)=>({tagName,attribs:{...a,src:safeUrl(a.src,true)}}),
      '*': (tagName,a)=>{
        if (a.style && /url\s*\(|expression|image-set|\\|\/\*/i.test(a.style)) {
          a.style = a.style.split(';').filter(s=>!/url\s*\(|expression|image-set|\\|\/\*/i.test(s)).join(';');
        }
        return {tagName,attribs:a};
      }
    }
  });
  let content = '';
  try { if (html) content = unpad(filter(html)); } catch { /* malformed sender CSS */ }
  if (!content.replace(/<[^>]*>/g,'').trim() && !content.includes('<img')) content = filter(plainMarkup(text));
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; base-uri 'none'; form-action 'none'"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
  body{margin:0;padding:12px;color:#202124;background:white;font:15px/1.5 Arial,sans-serif;overflow-wrap:break-word}
  table,div,section,article{max-width:100%!important;box-sizing:border-box}
  img{max-width:100%!important;height:auto!important}a{color:#174eb6;overflow-wrap:anywhere}pre{overflow-wrap:anywhere;white-space:pre-wrap;font:inherit;margin:0}
  .image-label{display:inline-block;max-width:100%;box-sizing:border-box;font:500 12px/1.4 Arial,sans-serif;color:#45546b;background:#f1f4f8;padding:3px 6px;border-radius:5px;vertical-align:middle;overflow-wrap:normal;word-break:normal;white-space:normal}
  a .image-label{color:#15589e}
  .image-label.logo{width:32px;height:32px;padding:0;text-align:center;font:bold 16px/32px Arial,sans-serif}
  .email-image,.image-label.empty{display:none}
  a .image-label.empty{display:inline-block}
  head:has(meta[content*="img-src https:"]) + body .email-image{display:contents}
  head:has(meta[content*="img-src https:"]) + body .email-image + .image-label{display:none}
  @media(max-width:330px){head:has(meta[content*="img-src 'none'"]) + body tr:has(>td:nth-child(3) .image-label){display:flex;flex-wrap:wrap;gap:4px}head:has(meta[content*="img-src 'none'"]) + body tr:has(>td:nth-child(3) .image-label)>td{width:auto!important;max-width:100%}}
  blockquote{margin:8px;padding-left:12px;border-left:3px solid #ddd}
  @media(max-width:640px){table{max-width:100%!important}td,th{white-space:normal!important;overflow-wrap:break-word}td[style*="padding:"]{padding-left:10px!important;padding-right:10px!important}td table{width:100%!important}}
  @media(max-width:270px){body{padding:4px}td[style*="padding:"]{padding-left:4px!important;padding-right:4px!important}td,th{overflow-wrap:anywhere}}
  </style></head><body dir="auto">${imagePlaceholders(content)}</body></html>`;
}
