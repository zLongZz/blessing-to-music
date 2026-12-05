import assert from 'node:assert/strict';
import { semanticPhraseSpec } from './blessing-music-bridge.mjs';

function buckets(items) {
  const groups=new Map();
  for (const item of items) {
    if (item.selected===null) continue;
    const e=item.elements[item.selected];
    const key=JSON.stringify([e.theme,e.operation]);
    if (!groups.has(key)) groups.set(key,{theme:e.theme,operation:e.operation,members:[]});
    groups.get(key).members.push({id:item.id,ref:e.ref,meaning:e.meaning,evidence:e.evidence,
      purposeRank:e.purpose.rank,sceneRank:e.scene.rank});
  }
  const byRelevance=(a,b)=>b.purposeRank-a.purposeRank || b.sceneRank-a.sceneRank || a.id.localeCompare(b.id,'en');
  const ranked=[...groups.values()];
  for (const g of ranked) g.members.sort(byRelevance);
  return ranked.sort((a,b)=>b.members[0].purposeRank-a.members[0].purposeRank ||
    b.members[0].sceneRank-a.members[0].sceneRank || b.members.length-a.members.length ||
    a.theme.localeCompare(b.theme,'zh-Hans') || a.operation.localeCompare(b.operation));
}

// A four-beat cell. Text length chooses rhythmic subdivision; semantic gesture chooses contour.
// Several texts may share it. Its numbers are compositional choices, not measured speech prosody.
function motif(group) {
  const length=[...group.members[0].evidence[0].quote.replace(/[\s\p{P}]/gu,'')].length;
  const contours={invite:[1,3,5,6],converge:[5,3,2,1],sustain:[3,3,2,1],
    acknowledge:[1,3,5,3],reveal:[2,3,4,6],withdraw:[5,4,3,2],resume:[2,3,5,4]};
  const notes=contours[group.operation] ?? [1,2,3,5];
  if(length<=5) return notes[0]+':2 '+notes[3]+':2';
  if(length<=12) return notes[0]+' '+notes[1]+' '+notes[3]+':2';
  return notes.join(' ');
}

function applyGroupOrder(groups, groupOrder, representatives) {
  const key = g => JSON.stringify([g.theme, g.operation]);
  if (groupOrder?.length) {
    const order = new Map(groupOrder.map((group, index) => [key(group), index]));
    groups.sort((a, b) => (order.get(key(a)) ?? groups.length) - (order.get(key(b)) ?? groups.length));
  }
  for (const choice of representatives ?? []) {
    const group = groups.find(candidate => key(candidate) === key(choice));
    const index = group?.members.findIndex(member => member.id === choice.sourceId) ?? -1;
    if (index > 0) group.members.unshift(...group.members.splice(index, 1));
  }
}

function templateTracks(tracks) {
  if (tracks === undefined) return {lead:[0,98,55,20], companion:[42,91,73,22]};
  assert.ok(tracks && Object.keys(tracks).length === 2 && ['lead','companion'].every(role =>
    Array.isArray(tracks[role]) && tracks[role].length === 4 &&
    tracks[role].every(value => Number.isInteger(value) && value >= 0 && value <= 127)
  ), '新曲的 tracks 需要 lead 和 companion 两组 [音色, 音量, 声像, 混响]；使用既有声部可传 baseSpec');
  return structuredClone(tracks);
}

/** Song form and original-language material for each section, suitable for independent lyric writing. */
export function planBaselineMusic(analysis, options={}) {
  const {maxGroups=3,bpm=96,tonicMidi=62,mode='major', title=analysis.scene.name+' · '+analysis.purpose.name}=options;
  assert.ok(Number.isSafeInteger(maxGroups)&&maxGroups>0,'maxGroups 须为正整数');
  assert.ok(typeof title==='string'&&title.trim()&&Number.isFinite(bpm)&&bpm>0,'曲名或速度无效');
  // The templates use degrees 1..6 and optionally octave-down doubling.
  assert.ok(Number.isInteger(tonicMidi) && tonicMidi>=12 && tonicMidi<=115,'示范编排的主音须在 MIDI 12–115');
  const ranked=buckets(analysis.items);
  if (analysis.hookId!=null) {
    const index=ranked.findIndex(g=>g.members.some(m=>m.id===analysis.hookId));
    if(index>0)ranked.unshift(...ranked.splice(index,1));
  }
  applyGroupOrder(ranked, options.groupOrder, options.materialIdByGroup);
  const tracks = templateTracks(options.tracks);
  const { targetSeconds } = options;
  const tailSeconds = 1;
  const pairSeconds = 32 * 60 / bpm;
  let pairs;
  if (targetSeconds !== undefined) {
    assert.ok(Number.isFinite(targetSeconds) && targetSeconds > tailSeconds,
      'targetSeconds 须大于曲尾余音的 1 秒');
    pairs = Math.max(1, Math.round((targetSeconds - tailSeconds) / pairSeconds));
    assert.ok(Number.isSafeInteger(pairs), '目标时间超出可生成范围');
  }
  const groupLimit = Math.min(maxGroups, pairs === undefined ? maxGroups : pairs + 1);
  const covered=ranked.slice(0,groupLimit), omitted=ranked.slice(groupLimit);
  const plan={title,groups:ranked,sections:[],unscored:analysis.items.filter(i=>i.selected===null).map(i=>i.id),
    deferred:omitted.map(g=>({theme:g.theme,operation:g.operation,ids:g.members.map(m=>m.id)}))};
  if(!covered.length)return {plan,spec:null};
  const hook=covered[0];
  // A verse introduces details, the chorus states the main gesture and can return after another verse.
  const verses = covered.length > 1 ? covered.slice(1) : [hook];
  const sections = [];
  for (let i = 0; i < (pairs ?? verses.length); i++) {
    sections.push({role:'主歌',g:verses[i % verses.length]}, {role:i ? '副歌再现' : '副歌',g:hook});
  }
  // A requested tempo stays fixed. With a duration alone, distribute its seconds across complete phrases.
  const sectionSeconds = pairs !== undefined && options.bpm === undefined
    ? (targetSeconds - tailSeconds) / sections.length : 16 * 60 / bpm;
  if (pairs !== undefined) plan.timing = {
    targetSeconds, actualSeconds: sections.length * sectionSeconds + tailSeconds,
    bpm: 16 * 60 / sectionSeconds, pairs
  };
  const spec={title,key:tonicMidi,mode,tailSeconds,tracks,
    form:[],phrases:{},entries:[]};
  for(const [index,{role,g}] of sections.entries()){
    const phrase=semanticPhraseSpec({id:g.members[0].id,music:{operation:g.operation}});
    const prefix='s'+index+'_';
    const notes={...phrase.phrases,opening:motif(g)};
    // Expose the hook in the chorus. A verse built from the same material uses its narrative variant.
    if(role==='主歌' && g===hook) notes.opening=phrase.phrases.opening;
    for(const [name,notation] of Object.entries(notes))spec.phrases[prefix+name]=notation;
    for(const entry of phrase.entries)spec.entries.push({...entry,section:index,phrase:prefix+entry.phrase});
    spec.form.push([role+' · '+g.theme,4,'4/4',sectionSeconds]);
    plan.sections.push({role,theme:g.theme,operation:g.operation,motif:notes.opening,
      startBeat:index*16,beats:16,sourceIds:g.members.map(m=>m.id),
      lyricMaterial:g.members.map(m=>({id:m.id,ref:m.ref,meaning:m.meaning,quotes:m.evidence}))});
  }
  return {plan,spec};
}
