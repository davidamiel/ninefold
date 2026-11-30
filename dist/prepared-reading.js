import {briefContents} from './reader-contents.js';

const conventional=/^(?:QUESTIONS? PRESENTED|PARTIES TO THE PROCEEDING|OPINIONS? BELOW|JURISDICTION|PROVISIONS INVOLVED|(?:CONSTITUTIONAL|STATUTORY)(?: AND (?:CONSTITUTIONAL|STATUTORY))? PROVISIONS?(?: INVOLVED)?|INTRODUCTION|STATEMENT(?: OF (?:THE )?(?:CASE|FACTS))?|SUMMARY OF (?:THE )?ARGUMENT|ARGUMENT|CONCLUSION)$/i;
const lower=(map,value)=>{let a=0,z=map.length;while(a<z){const m=(a+z)>>>1;if(map[m]<value)a=m+1;else z=m}return a};
const textOf=block=>block.segments.map(s=>s.text).join('');

export function printedPageLabel(page,index){
 if(page?.label&&String(page.label)!==String(page.number)&&String(page.label)!==String(index+1))return page.label;
 const lines=page?.text?.split('\n').map(s=>s.trim()).filter(Boolean)||[];
 const folio=[lines[0],lines.at(-1)].find(s=>s&&/^\(?\s*(?:\d{1,4}|[ivxlcdm]+)\s*\)?$/.test(s));
 return folio?.replace(/[()\s]/g,'')||page?.label||page?.number||index+1;
}

// Audio preparation blocks are synthesis units, not the document's typography.
// Reconstruct presentation from the filing's source-pinned headings and layout.
export function preparedReading(body,{pages,structure={},layout={},brief=false}){
 const expanded=Object.entries(layout).flatMap(([page,item])=>(item.headings||[]).filter(h=>Number.isInteger(h.start)&&h.end>h.start&&(h.expectedText===undefined||pages[page]?.text.slice(h.start,h.end)===h.expectedText)).map(h=>({...h,page:Number(page)})));
 const printed=(brief?briefContents(pages).headings:[]).filter(h=>!expanded.some(e=>e.page===h.page&&e.start<h.end&&h.start<e.end));
 const summary=structure.headings?.find(h=>/^SUMMARY OF (?:THE )?ARGUMENT$/i.test(h.text));
 const argument=structure.headings?.find(h=>/^ARGUMENT$/i.test(h.text));
 const after=(a,b)=>a.page>b.page||a.page===b.page&&a.start>=b.start;
 const inSummary=h=>summary&&argument&&after(h,summary)&&!after(h,argument)&&h!==summary;
 const headings=[...expanded,...printed,...(structure.headings||[]).filter(h=>!inSummary(h)&&![...expanded,...printed].some(p=>p.page===h.page&&p.start<h.end&&h.start<p.end)&&(!brief||!printed.length||conventional.test(h.text)))].sort((a,b)=>a.page-b.page||a.start-b.start);
 for(const paragraph of body.paragraphs){
  if(paragraph.kind!=='heading'||! /^(?:[IVXLC]+|[A-Za-z]|\d{1,2})[.)]?$/.test(paragraph.text.trim()))continue;
  const first=paragraph.segments[0],last=paragraph.segments.at(-1);
  if(first.page!==last.page||headings.some(h=>h.page===first.page&&h.start<=first.map[0]&&h.end>first.map[0]))continue;
  headings.push({page:first.page,start:first.map[0],end:last.map.at(-1)+1,text:paragraph.text.trim(),level:/^[a-z]/.test(paragraph.text)?2:/^[A-H][.)]?$/.test(paragraph.text)?1:0});
 }
 const omissions=new Map();
 for(let page=0;page<pages.length;page++){
  const raw=pages[page].text,lines=[...raw.matchAll(/[^\n]+/g)].filter(m=>m[0].trim());
  for(const line of [lines[0],lines.at(-1)].filter(Boolean)){
   if(!/^\s*\(?\s*(?:\d{1,4}|[ivxlcdm]+)\s*\)?\s*$/.test(line[0]))continue;
   if(headings.some(h=>h.page===page&&h.start<=line.index&&h.end>line.index))continue;
   if(!omissions.has(page))omissions.set(page,[]);
   omissions.get(page).push({start:line.index,end:line.index+line[0].length});
  }
 }
 const blocks=[];
 for(const [paragraphIndex,paragraph]of body.paragraphs.entries()){
  let current=null,sourceCursor=0;
  for(const segment of paragraph.segments){
   const {page,text,map}=segment,sourceHeadings=headings.filter(h=>h.page===page),cuts=new Set([0,text.length]);
   const origin=sourceCursor;sourceCursor+=text.length;
   const raw=pages[page].text;
   const starts=(layout[page]?.paragraphStarts||[]).map(n=>{const line=raw.lastIndexOf('\n',n-1)+1;return /^[\s“‘"'([{]*$/.test(raw.slice(line,n))?line+raw.slice(line,n).search(/\S|$/):n}).filter(n=>{const at=lower(map,n);return !(segment.citations||[]).some(c=>c.start<=at&&at<c.end)});
   const quotes=(layout[page]?.quotes||[]).filter(q=>q.expectedText===undefined||raw.slice(q.start,q.end)===q.expectedText);
   const cutsAt=[...starts,...sourceHeadings.flatMap(h=>[h.start,h.end]),...quotes.flatMap(r=>[r.start,r.end]),...(omissions.get(page)||[]).flatMap(r=>[r.start,r.end])];
   for(const point of cutsAt){const at=lower(map,point);if(at>0&&at<text.length&&/[\p{L}\p{N}]/u.test(text[at-1])&&/[\p{L}\p{N}]/u.test(text[at]))continue;cuts.add(at);}
   const ordered=[...cuts].sort((a,b)=>a-b);
   for(let j=0;j<ordered.length-1;j++){
    let a=ordered[j],z=ordered[j+1];while(a<z&&/\s/.test(text[a]))a++;while(z>a&&/\s/.test(text[z-1]))z--;
    if(a===z)continue;
    const start=map[a],end=map[z-1]+1;
    if((omissions.get(page)||[]).some(r=>start>=r.start&&end<=r.end))continue;
    const heading=paragraph.kind==='footnote'?undefined:sourceHeadings.find(h=>start>=h.start&&start<h.end);
    const quote=quotes.find(q=>start>=q.start&&start<q.end);
    const kind=paragraph.kind==='footnote'?'footnote':heading?'heading':quote?'quote':'paragraph';
    const boundary=starts.some(n=>Math.abs(n-start)<=2)||[...sourceHeadings,...quotes].some(h=>Math.abs(h.start-start)<=2||Math.abs(h.end-start)<=2);
    const piece={...segment,paragraphIndex,canonicalStart:origin+a,canonicalEnd:origin+z,text:text.slice(a,z),map:map.slice(a,z),citations:(segment.citations||[]).filter(c=>c.start<z&&c.end>a&&!(c.suppressReference&&c.canonical==='Editorial citation notation'&&/^\(?(?:[IVXLC]+|[A-Za-z]|\d{1,2})[.)]\s*$/.test(c.label))).map(c=>({...c,start:Math.max(0,c.start-a),end:Math.min(z,c.end)-a}))};
    if(current&&(kind!==current.kind||heading!==current.heading||boundary&&!['heading','footnote'].includes(kind)))current=null;
    if(!current){
     const previous=blocks.at(-1),first=piece.map[0],last=previous?.segments.at(-1);
     // PDF page edges do not create paragraphs. Keep continuous prose together.
     const unfinished=previous&&!/[.!?:;][”’"'\])]*$/.test(textOf(previous));
     const continuedCitation=(segment.citations||[]).some(c=>c.continuation&&c.start<=a&&a<c.end);
     const prose=['paragraph','quote'].includes(kind)&&['paragraph','quote'].includes(previous?.kind);
     const continuation=kind==='heading'&&previous?.kind===kind&&heading&&previous.heading===heading||prose&&last?.page!==page&&(layout[page]?.startsParagraph===false&&!starts.some(n=>n<=first+2)||unfinished||continuedCitation);
     current=continuation?previous:{kind,heading,label:paragraph.label,citationOnly:paragraph.citationOnly,paragraphs:[paragraphIndex],segments:[]};
     if(continuation&&kind==='quote')current.kind='quote';
     if(!continuation)blocks.push(current);else if(!current.paragraphs.includes(paragraphIndex))current.paragraphs.push(paragraphIndex);
    }
    const previousPiece=current.segments.at(-1);
    if(previousPiece&&!(previousPiece.paragraphIndex===paragraphIndex&&previousPiece.canonicalEnd===piece.canonicalStart)){piece.text=' '+piece.text;piece.map.unshift(piece.map[0]);piece.citations=piece.citations.map(c=>({...c,start:c.start+1,end:c.end+1}));}
    current.segments.push(piece);
   }
  }
 }
 // Without a source structure, retain only genuinely standalone authored labels.
 if(!headings.length)for(const b of blocks){const original=body.paragraphs[b.paragraphs[0]],text=textOf(b);if(original.kind==='heading'&&(conventional.test(text)||/^(?:[IVXLC]+|[A-Z]|\d{1,2})[.)]?$/.test(text)))b.kind='heading';}
 return blocks.map(block=>({...block,text:textOf(block)}));
}

export function preparedOutline(blocks){
 return blocks.filter(b=>b.kind==='heading').map(b=>({text:b.heading?.text||b.text,label:b.heading?.text||b.text,level:b.heading?.level||0,page:b.segments[0].page,offset:b.segments[0].map[0]}));
}
