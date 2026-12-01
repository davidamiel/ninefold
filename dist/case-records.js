// Explicit appendix locators identify a case filing even when older reviewed
// citation metadata classified them as a generic court record.


export function normalizeCaseReference(ref) {
 const label=String(ref.fullLabel||ref.label||ref.canonical||'').trim();
 const appendix=/^(?:(?:Pet(?:ition)?\.?\s+)?App(?:endix)?\.(?:\s+to\s+(?:(?:the\s+)?Pet(?:ition)?\.?|Application|Response))?|J\.?\s*A\.?|Joint Appendix)\s*(?:at\s+)?\d+[a-z]?\b/i.test(label);
 return appendix&&['record','reference','appendix'].includes(ref.type)?{...ref,type:'appendix'}:ref;
}


export function appendixLocator(ref) {
 const label=String(ref.locatorLabel||ref.fullLabel||ref.label||ref.canonical||'');
 const match=label.match(/(?:(?:Pet(?:ition)?\.?\s*)?(?:App\.|Appendix)(?:\s+to\s+(?:the\s+)?(?:Pet(?:ition)?\.?|Application|Response))?|J\.?\s*A\.?|Joint Appendix|\bat)\s*(?:at\s+|pp?\.\s*)?(\d+[a-z]?)(?:\s*[–—-]\s*(\d+[a-z]?))?/i);
 if(!match)return null;
 const fullEnd=(start,end)=>{if(!end)return undefined;const a=start.match(/^(\d+)([a-z]?)$/i),b=end.match(/^(\d+)([a-z]?)$/i);return (b[1].length<a[1].length?a[1].slice(0,a[1].length-b[1].length):'')+b[1]+(b[2]||a[2]);};
 const ranges=[{page:match[1],endPage:fullEnd(match[1],match[2])}];let rest=label.slice(match.index+match[0].length);
 for(;;){const next=rest.match(/^,\s*(?:(?:and|or)\s+)?(\d+[a-z]?)(?:\s*[–—-]\s*(\d+[a-z]?))?/i);if(!next)break;const suffix=rest.slice(next[0].length);if(/^\s+(?:U\.?\s*S\.?|S\.\s*Ct\.|F\.|L\.\s*Ed\.)/.test(suffix))break;ranges.push({page:next[1],endPage:fullEnd(next[1],next[2])});rest=suffix;}
 return {...ranges[0],label:'p. '+ranges.map(r=>r.page+(r.endPage?'–'+r.endPage:'')).join(', '),...(ranges.length>1?{ranges}:{})};
}

const appendixIndexes=new WeakMap();
const appendixKey=value=>{
 const match=String(value||'').trim().match(/^(\d+)([a-z]?)$/i);
 return match?Number(match[1])+match[2].toLowerCase():null;
};

export function appendixPage(data,citation,range) {
 let index=appendixIndexes.get(data);
 if(!index){
  index={explicit:new Map(),plain:new Map(),labels:new Map()};
  const add=(map,key,page)=>{
   if(!key)return;
   if(!map.has(key))map.set(key,new Set());
   map.get(key).add(page);
  };
  for(const [page,p] of data.pages.entries()){
   const lines=p.text.trim().split('\n').filter(line=>line.trim());
   for(const line of [...lines.slice(0,3),...lines.slice(-3)]){
    const text=line.trim().replace(/^(\d+[a-z])\1$/i,'$1');
    const keyed=text.match(/^[[(\s–—-]*(?:((?:Pet\.?\s*)?App\.?|J\.?\s*A\.?)[\s:#–—-]*)?(?:A(\d+)|(\d+[a-z]?))[\s\])–—-]*$/i);
    if(!keyed)continue;
    const key=appendixKey(keyed[2]?keyed[2]+'a':keyed[3]);
    add(keyed[1]||keyed[2]?index.explicit:index.plain,key,page);
   }
   if(p.label&&String(p.label)!==String(page+1))add(index.labels,appendixKey(p.label),page);
  }
  appendixIndexes.set(data,index);
 }
 const key=appendixKey(appendixLocator({type:'appendix',label:citation})?.page);
 const within=pages=>[...(pages||[])].filter(i=>!range||i>=range.startPage&&(i<range.endPage||i===range.endPage&&range.endOffset>0));
 const stamped=within(index.explicit.get(key)),printed=within(index.plain.get(key));
 const matches=stamped.length?stamped:printed.length?printed:within(index.labels.get(key));
 return matches.length===1?matches[0]:-1;
}


export function selectAppendixPages(data,reference,sourceRange) {
 const ref=normalizeCaseReference(reference),locator=appendixLocator(ref);
 if(ref.type!=='appendix'||!locator?.page)return null;
 const requested=locator.ranges||[{page:locator.page,endPage:locator.endPage}];
 const pages=[],missing=[],seen=new Set();
 for(const range of requested){
  const first=range.page.match(/^(\d+)([a-z]?)$/i),last=(range.endPage||range.page).match(/^(\d+)([a-z]?)$/i);
  if(!first||!last||first[2]!==last[2]||Number(last[1])<Number(first[1])||Number(last[1])-Number(first[1])>=data.pages.length)return {locator,pages:[],missing:[range.page],complete:false};
  for(let n=Number(first[1]);n<=Number(last[1]);n++){
   const label=n+first[2],index=appendixPage(data,'App. '+label,sourceRange);
   if(index<0){missing.push(label);continue;}
   if(!seen.has(index)){seen.add(index);pages.push({...data.pages[index],sourceIndex:index,printedLabel:label});}
  }
 }
 return {locator,pages,missing,complete:missing.length===0&&pages.length>0,targetPage:pages[0]?.sourceIndex??-1};
}
