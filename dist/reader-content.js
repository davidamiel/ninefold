// Persist only a constrained reader tree, never arbitrary HTML or private annotations.
const tags=new Set(['span','div','p','br','strong','b','em','i','u','sup','sub','h2','h3','h4','section','header','small','details','summary','button','img','footer','a']);
const attrs=new Set(['class','role','aria-level','aria-label','data-page','data-marker-page','data-text-doc','data-map-key','data-ref-key','data-action','data-value','tabindex','src','alt','data-start','data-seek-start','data-turn','data-end','href','rel','target']);
const classes=new Set(['source-page','counsel-block','reader-inserted-marker','page-marker','page-text','reader-section-heading','minor','citation','footnote-anchor','reader-footnotes','footnote-entry','speaker-turn','justice-turn','advocate-turn','speaker-message','speaker-avatar','transcript-face','conversation-header','transcript-credit','transcript-paragraph','turn-time','illustrated-speaker','outline']);
const allowedClass=c=>classes.has(c)||/^editor-indent-[1-4]$/.test(c)||/^counsel-(?:cell|left|right|full|row-(?:[0-9]|[1-5][0-9]|6[0-3]))$/.test(c);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function captureReader(root){
 function node(n){if(n.nodeType===3)return n.data;if(n.nodeType!==1)return null;if(n.matches('.document-title,.document-margin'))return null;
 const children=[...n.childNodes].flatMap(c=>{const v=node(c);return v===null?[]:Array.isArray(v)?v:[v]});if(!tags.has(n.localName)||n.matches('mark'))return children;
 const a={};for(const x of n.attributes){if(!attrs.has(x.name))continue;if(x.name==='class'){const value=x.value.split(/\s+/).filter(allowedClass).join(' ');if(value)a.class=value;}else if(x.name==='data-action'&&!['footnote-preview','transcript-seek','listen'].includes(x.value))continue;else if(x.name==='src'&&(/[:]|^\/\//.test(x.value)||x.value.includes('..')))continue;else if(x.name==='href'&&!/^https?:\/\//.test(x.value))continue;else a[x.name]=x.value;}
 // Browsers may use styled spans for underline / italic formatting.
 let value={tag:n.localName,attrs:a,children};for(const [style,pattern,tag]of [['fontWeight',/bold|[6-9]00/,'strong'],['fontStyle',/italic/,'em'],['textDecoration',/underline/,'u']])if(pattern.test(n.style[style]||''))value={tag,attrs:{},children:[value]};return value;
 }
 return [...root.childNodes].flatMap(n=>{const v=node(n);return v===null?[]:Array.isArray(v)?v:[v]});
}
export function validateReaderContent(value){
 if(!value||Object.keys(value).some(k=>!['revision','nodes','references'].includes(k))||typeof value.revision!=='string'||!Array.isArray(value.nodes)||!Array.isArray(value.references))throw Error('Invalid reader content.');
 let count=0;function check(n,depth=0){if(++count>500000||depth>80)throw Error('Reader content is too complex.');if(typeof n==='string')return;if(!n||!tags.has(n.tag)||!Array.isArray(n.children)||!n.attrs||Object.keys(n).some(k=>!['tag','attrs','children'].includes(k)))throw Error('Invalid reader element.');for(const [k,v]of Object.entries(n.attrs)){if(k==='href'&&!/^https?:\/\//.test(v)||!attrs.has(k)||typeof v!=='string'||k==='class'&&v.split(/\s+/).some(c=>!allowedClass(c))||k==='src'&&(/[:]|^\/\//.test(v)||v.includes('..'))||k==='data-action'&&!['footnote-preview','transcript-seek','listen'].includes(v))throw Error('Unsafe reader attribute.');}n.children.forEach(c=>check(c,depth+1));}value.nodes.forEach(n=>check(n));
 const allowed=new Set(['key','label','type','canonical','fromDoc','caseName','page','offset','passage','number','name','popupText','sidebarText']);for(const r of value.references){if(!r||typeof r.key!=='string'||Object.keys(r).some(k=>!allowed.has(k)||!['string','number'].includes(typeof r[k])))throw Error('Invalid reader reference.');}return value;
}
export function renderReaderContent(value){validateReaderContent(value);function html(n){if(typeof n==='string')return esc(n);return '<'+n.tag+Object.entries(n.attrs).map(([k,v])=>' '+k+'="'+esc(v)+'"').join('')+'>'+n.children.map(html).join('')+(['br','img'].includes(n.tag)?'':'</'+n.tag+'>');}return value.nodes.map(html).join('');}
export function readerText(value){const text=n=>typeof n==='string'?n:n.children.map(text).join('');return value.nodes.map(text).join('');}

export function readerOutline(content) {
 const headings=[];
 const label=node=>typeof node==='string'?node:node.children.map(label).join('');
 function visit(node){
  if(typeof node==='string')return;
  if(node.attrs.class?.split(' ').includes('reader-section-heading')){
   headings.push({index:headings.length,text:label(node),level:Math.max(0,Number(node.attrs['aria-level']||2)-2)});
  }
  node.children.forEach(visit);
 }
 content.nodes.forEach(visit);
 return headings;
}

// Normalize typography and citation joins while retaining source offsets.
function cleanCitationJoins(text,map,citations,seams,preceding=''){
 const keep=new Uint8Array(text.length).fill(1);
 const offsets=()=>{const out=[0];for(let i=0;i<keep.length;i++)out.push(out[i]+keep[i]);return out};
 let changed=true;
 while(changed){
  changed=false;
  const prefix=offsets(),indexes=[];
  for(let i=0;i<keep.length;i++)if(keep[i])indexes.push(i);
  const value=indexes.map(i=>text[i]).join(''),points=seams.map(i=>prefix[i]);
  const touches=(a,z,inside=false)=>points.some(p=>inside?a<p&&p<z:a<=p&&p<=z);
  const remove=(a,z)=>{for(let i=a;i<z;i++)if(keep[indexes[i]]){keep[indexes[i]]=0;changed=true}};
  const markers=citations.filter(hit=>!hit.keepInline).map(hit=>({start:prefix[hit.start],end:prefix[hit.end]}));
  const runs=[];
  for(const marker of markers){
   const run=runs.at(-1);
   if(run&&/^[ \t,;]*$/.test(value.slice(run.end,marker.start)))run.end=marker.end;
   else runs.push({...marker});
  }
  for(const run of runs){
   const lead=value.slice(0,run.start),before=(lead.trim()?preceding:preceding.replace(/(?:\[\d+\][ \t,;]*)+$/,''))+lead,stop=value.slice(run.end).match(/^[ \t]*\.(?![ \t]*\.|\d)/);
   if(!stop)continue;
   if(/[.!?][”’"')\]]*\s*$/.test(before))remove(run.end,run.end+stop[0].length);
   else if(/,\s*$/.test(before)&&!/(?:e\.g|i\.e)\.,\s*$/i.test(before)){
    const comma=lead.lastIndexOf(',');if(comma>=0)remove(comma,comma+1);
   }
  }
  for(const m of value.matchAll(/[ \t]{2,}/g))if(touches(m.index,m.index+m[0].length))remove(m.index+1,m.index+m[0].length);
  for(const m of value.matchAll(/[ \t]+(?=[,;:!?)\]])/g)){
   const a=m.index,z=a+m[0].length;
   if(/[)\]]/.test(value[z])&&/(?:\.[ \t]*){3}$/.test(value.slice(0,a)))continue;
   remove(a,z);
  }
  for(const m of value.matchAll(/[ \t]+(?=\.)/g)){
   const a=m.index,z=a+m[0].length;
   if(!value.slice(0,a).trimEnd().endsWith('.')&&!/^\.\s*\./.test(value.slice(z)))remove(a,z);
  }
  for(const m of value.matchAll(/\([ \t]+/g))if(touches(m.index,m.index+m[0].length))remove(m.index+1,m.index+m[0].length);
  for(const m of value.matchAll(/\([ \t]*\)|\[[ \t]*\]/g))if(touches(m.index,m.index+m[0].length,true))remove(m.index,m.index+m[0].length);
  for(const m of value.matchAll(/([,;:])[ \t]*([,;.])/g))if(touches(m.index,m.index+m[0].length)){
   if(m[2]==='.'&&/^(?:\.(?:[ \t]*\.){2}|\.\d)/.test(value.slice(m.index+m[0].length-1)))continue;
   if(m[2]===','&&m[1]!==',')remove(m.index+m[0].length-1,m.index+m[0].length);
   else remove(m.index,m.index+1);
  }
  for(const m of value.matchAll(/\.[ \t]*\./g)){
   const a=m.index,z=a+m[0].length;
   if(touches(a,z)&&!value.slice(0,a).trimEnd().endsWith('.')&&!value.slice(z).trimStart().startsWith('.'))remove(a+1,z);
  }
  for(const m of value.matchAll(/[!?][ \t]+\./g))if(touches(m.index,m.index+m[0].length))remove(m.index+1,m.index+m[0].length);
  for(const m of value.matchAll(/,[ \t]*(?=[)\]])/g))if(touches(m.index,m.index+m[0].length+1))remove(m.index,m.index+1);
 }
 const prefix=offsets();
 return {text:text.split('').filter((_,i)=>keep[i]).join(''),map:map.filter((_,i)=>keep[i]),
  citations:citations.map(hit=>({...hit,start:prefix[hit.start],end:prefix[hit.end]})).filter(hit=>hit.end>hit.start)};
}

export function numberedReading(text,map,citations,preceding=''){
 // Only the preceding join can affect this page; bound reference-list lookback.
 preceding=preceding.slice(-512);
 let value='',out=[],at=0,hits=[],seams=[];map=map||Array.from({length:text.length},(_,i)=>i);
 const append=(start,end)=>{for(let i=start;i<end;i++)out.push(map[i])};
 const ordered=citations.slice().sort((a,b)=>a.start-b.start);
 for(const [index,hit]of ordered.entries()){
  if(hit.start<at)continue;
  value+=text.slice(at,hit.start);append(at,hit.start);
  if(hit.suppressReference||hit.continuation&&!hit.keepInline){seams.push(value.length);at=hit.end;continue}
  if(hit.keepInline){
   const next=ordered.slice(index+1).find(candidate=>!(candidate.keepInline&&candidate.ref?.key===hit.ref.key&&!text.slice(candidate.start,candidate.end).trim()));let end=hit.end;
   if(hit.type==='case'&&next?.continuation&&!next.keepInline&&hit.ref.key===next.ref?.key&&/^[\s,]*$/.test(text.slice(hit.end,next.start))){
    const tail=text.slice(hit.start,end).match(/[\s,]+$/);if(tail)end-=tail[0].length;
   }
   const start=value.length;value+=text.slice(hit.start,end);append(hit.start,end);hits.push({...hit,start,end:value.length});
   if(end!==hit.end)seams.push(value.length);
   at=hit.end;continue;
  }
  const prefix=preceding+value;let end=hit.end;
  const stop=text.slice(end).match(/^[ \t]*([.,])/);
  if(stop&&(stop[1]==='.'&&/[.!?][”’"')\]]*\s*$/.test(prefix)||stop[1]===','&&/,\s*$/.test(prefix)))end+=stop[0].length;
  const start=value.length,label='['+hit.ref.number+']';value+=label;
  out.push(...Array.from({length:label.length},(_,i)=>i===label.length-1?map[hit.end-1]:map[hit.start]));
  hits.push({...hit,start,end:value.length});seams.push(start,value.length);at=end;
 }
 value+=text.slice(at);append(at,map.length);
 return seams.length||/[ \t]+[,;:.!?)\]]/.test(value)?cleanCitationJoins(value,out,hits,seams,preceding):{text:value,map:out,citations:hits};
}

// Clean one logical paragraph before splitting it back into original PDF pages.
export function numberedParagraph(parts){
 let text='';const starts=[],citations=[];
 for(const [partIndex,part]of parts.entries()){
  const start=text.length;starts.push(start);text+=part.text;
  citations.push(...(part.citations||[]).map(hit=>({...hit,start:start+hit.start,end:start+hit.end,_part:partIndex})));
 }
 const reading=numberedReading(text,null,citations),result=parts.map(part=>({...part,text:'',map:[],citations:[]}));
 let owner=0;
 for(let i=0;i<reading.text.length;i++){
  const origin=reading.map[i];while(owner+1<parts.length&&origin>=starts[owner+1])owner++;
  result[owner].text+=reading.text[i];result[owner].map.push(parts[owner].map[origin-starts[owner]]);
 }
 let offset=0;const displayStarts=result.map(part=>{const start=offset;offset+=part.text.length;return start});
 for(const {_part,...hit}of reading.citations)result[_part].citations.push({...hit,start:hit.start-displayStarts[_part],end:hit.end-displayStarts[_part]});
 return result;
}
