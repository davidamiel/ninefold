import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalizeCaseReference,selectAppendixPages} from '../dist/case-records.js';
const read=relative=>JSON.parse(fs.readFileSync(new URL('../dist/'+relative,import.meta.url),'utf8'));
const source=read('data/current-docs/25-842-341e3e95926f.json');
const expected=[
 ['Pet. App. 1a-30a',30,'1a','30a'],
 ['Pet. App. 31a-32a',2,'31a','32a'],
 ['Pet. App. 33a-36a, 59a-61a, 62a-68a',14,'33a','68a'],
 ['Pet. App. 109a-15a, 121a-27a',14,'109a','127a'],
 ['Pet. App. 37a-58a, 69a-108a',62,'37a','108a'],
 ['Pet. App. 128a-34a, 135a-40a',13,'128a','140a'],
];
for(const [label,count,first,last] of expected){
 const ref={type:'record',label,canonical:label};
 assert.equal(normalizeCaseReference(ref).type,'appendix');
 const selection=selectAppendixPages(source,ref);
 assert(selection.complete,label);assert.equal(selection.pages.length,count,label);
 assert.equal(selection.pages[0].printedLabel,first);assert.equal(selection.pages.at(-1).printedLabel,last);
 assert(selection.pages.every(p=>p.text.trimStart().startsWith(p.printedLabel+'\n')),'Each pinpoint selects its actual printed page');
}
const selected=selectAppendixPages(source,{type:'record',label:expected[3][0]});
assert.equal(selected.targetPage,112,'109a is source PDF page 113, not the final pinpoint or PDF page 109');
assert(selected.pages[0].text.includes('Board of Immigration Appeals'));
assert.deepEqual(selected.pages.map(p=>p.printedLabel),['109a','110a','111a','112a','113a','114a','115a','121a','122a','123a','124a','125a','126a','127a']);
assert.equal(selectAppendixPages(source,{type:'appendix',label:'Pet. App. 999a'}).complete,false);
assert.equal(normalizeCaseReference({type:'case',label:'523 F. App’x 783'}).type,'case');
assert.equal(normalizeCaseReference({type:'record',label:'ECF No. 109 at 15'}).type,'record');
console.log('Case-record checks passed: same-case appendix citations, combined ranges, shortened end pages and exact printed pages.');
