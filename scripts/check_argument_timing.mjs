import assert from 'node:assert/strict';
import fs from 'node:fs';
import {sentenceAtTime} from '../dist/transcript-timing.js';
const read=name=>JSON.parse(fs.readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url),'utf8'));
const term=read('current-term'),alignment=read('argument-alignment');
let recordings=0,turns=0,words=0;
for(const c of term.cases.filter(c=>c.audio?.url)){
 const record=alignment[c.id];assert(record?.sessions?.length,`Recording has no synchronized transcript: ${c.id}`);
 const session=record.sessions.find(s=>s.audioUrl===c.audio.url)||(record.sessions.length===1?record.sessions[0]:null);assert(session,`No timing for the published recording: ${c.id}`);
 const official=session.timingMethod==='speech-aligned';
 assert(official||/Oyez/i.test(record.attribution||''),`${c.id}: unverified timing source`);
 assert(session.turns.length>1,c.id);
 const duration=session.alignmentQuality?.duration??Math.max(...session.turns.map(t=>t.end));assert(Number.isFinite(duration)&&duration>0,c.id);
 let previous=-1;
 for(const [index,turn] of session.turns.entries()){
  // Older imports keep untimed cross-talk/codas as zero-length source records.
  // Newly source-version-bound alignments must time every displayed turn.
  if(!session.sourceSha256&&turn.start===turn.end)continue;
  assert(turn.start>=0&&turn.end>turn.start&&turn.end<=duration+.001,`${c.id}: invalid speaker interval`);
  assert(turn.start>=previous-.001,`${c.id}: reversed speaker order`);previous=turn.start;
  if(official)assert(turn.words?.length,`${c.id}: speaker has no word timings`);
  let offset=-1,start=-1;
  for(const word of turn.words||[]){
   assert(Number.isInteger(word[0])&&word[0]>offset&&word[0]<turn.text.length,`${c.id}: invalid text offset`);
   assert(word[1]>=start&&word[2]>=word[1]&&word[2]<=duration+.001,`${c.id}: invalid word interval`);
   if(session.sourceSha256)assert(word[2]>word[1]&&word[1]>=turn.start&&word[2]<=turn.end+.001,`${c.id}: a new word cue escapes its speaker turn`);
   offset=word[0];start=word[1];words++;
  }
  for(const time of [turn.start,turn.start+(turn.end-turn.start)/2,Math.max(turn.start,turn.end-.001)]){
   const sentence=sentenceAtTime(turn,time);assert(sentence&&sentence.start>=0&&sentence.end<=turn.text.length,`${c.id}: highlighting has a hole`);
  }
  turns++;
 }
 const transcript=c.documents.find(d=>d.category==='Argument'&&d.type==='Transcript'&&d.date===c.argued);
 assert(transcript,`${c.id}: no matching original transcript`);
 if(session.sourceSha256)assert.equal(session.sourceSha256,transcript.sourceSha256,`${c.id}: timings refer to a different source revision`);
 recordings++;
}
console.log(`Argument timing checks passed: ${recordings} recordings, ${turns} speaker turns, ${words} word cues.`);
