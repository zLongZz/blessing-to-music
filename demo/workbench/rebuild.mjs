// Regenerate the two offline previews after an algorithm or example change.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import wavEncoder from 'wav-encoder';
import {composeFromTexts} from '../../research/text-to-music.mjs';
import {renderMusicV2} from '../../research/music-function-v2.mjs';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const round=x=>Number(x.toFixed(4));
const page=new URL('index.html',import.meta.url);
const html=await readFile(page,'utf8');
const marker=/<script id="data" type="application\/json">([\s\S]*?)<\/script>/;
const presets=JSON.parse(html.match(marker)[1]);

// The CLI exports a stereo master. Mix down and low-pass before decimation
// for the self-contained browser preview. Compute peaks from that same mix.
async function preview(wav,seconds) {
  assert.equal(wav.readUInt16LE(22),2);
  assert.equal(wav.readUInt32LE(24),48000);
  assert.equal(wav.readUInt16LE(34),24);
  assert.equal(wav.toString('ascii',36,40),'data');
  const frames=(wav.length-44)/6;
  assert.equal(frames,Math.round(seconds*48000));
  const mono=new Float32Array(frames);
  for(let i=0,j=44;i<frames;i++,j+=6) mono[i]=(wav.readIntLE(j,3)+wav.readIntLE(j+3,3))/16777216;
  const taps=Array.from({length:33},(_,i)=>{
    const x=i-16;
    return (x ? Math.sin(.45*Math.PI*x)/(Math.PI*x) : .45)*(.54+.46*Math.cos(Math.PI*x/16));
  });
  const sum=taps.reduce((a,b)=>a+b,0);
  const small=new Float32Array(Math.ceil(frames/2));
  for(let i=0;i<small.length;i++) {
    let val=0;
    for(let j=0;j<taps.length;j++)val+=(mono[2*i+j-16]??0)*taps[j];
    small[i]=val/sum;
  }
  const wave=Array.from({length:640},(_,i)=>{
    const slice=small.subarray(Math.floor(i*small.length/640),Math.floor((i+1)*small.length/640));
    return [round(Math.min(...slice)),round(Math.max(...slice))];
  });
  const encoded=await wavEncoder.encode({sampleRate:24000,channelData:[small]},{bitDepth:16});
  return {wave,audio:Buffer.from(encoded).toString('base64')};
}

for(const name of ['graduation','wedding']) {
  const config=JSON.parse(await read('../../examples/text-to-music/research-'+name+'.json'));
  const input=name==='graduation'
    ? (await read('../../examples/text-to-music/graduation.jsonl')).trim().split(/\r?\n/).map(JSON.parse)
    : JSON.parse(await read('../../examples/blessings.demo.json')).guests;
  const {analysis,plan,piece}=await composeFromTexts(input,config);
  assert.equal(plan.research.status,'composed');
  const {midi,duration}=piece;
  const {parts,candidates,candidateId}=plan.research;
  const choice=candidates.find(x=>x.id===candidateId);
  const {title,coverQuote}=presets[name];
  const items=analysis.items.map(item=>({id:item.id,text:item.text,
    elements:item.elements.flatMap(e=>e.scoreEvidence.map(q=>({
      theme:e.theme,quote:q.quote,rank:e.purpose.rank,scene:e.scene.rank
    })))}));
  assert.ok(items.some(x=>x.text.includes(coverQuote)));
  const sections=plan.sections.map(s=>({
    name:s.role,theme:s.theme,quote:s.lyricMaterial[0].quotes[0].quote,
    at:round(midi.header.ticksToSeconds(s.startBeat*midi.header.ppq)),bars:s.bars
  }));
  const tracks=midi.tracks.map(t=>({
    name:parts.find(p=>p.id===t.name).name,
    notes:t.notes.map(n=>[round(n.time),round(n.duration),n.midi,Math.round(n.velocity*127)])
  }));
  const {wavBytes}=await renderMusicV2(piece);
  presets[name]={title,scene:analysis.scene.name,purpose:analysis.purpose.name,coverQuote,
    parts:tracks.map(t=>t.name),secs:round(duration),candidate:choice.title,meter:choice.meter,
    items,sections,tracks,...await preview(wavBytes,duration)};
  console.log(name,items.length,'texts',sections.length,'sections',round(duration),'seconds');
}

const data=JSON.stringify(presets).replaceAll('<','\\u003c');
const next=html.replace(marker,()=>'<script id="data" type="application/json">'+data+'</script>');
if(process.argv.includes('--check'))assert.ok(html===next,'Offline previews need to be rebuilt');
else await writeFile(page,next);
