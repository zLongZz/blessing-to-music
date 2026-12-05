import assert from 'node:assert/strict';
import tone from '@tonejs/midi';
import { composeMusicV2, encodeMidiV2 } from './music-function-v2.mjs';

const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[ch]));
const enharmonics = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const types = ['whole','half','quarter','eighth','16th','32nd','64th','128th'];

function pitchXml(midi) {
  const [step, accidental] = enharmonics[((midi % 12)+12)%12];
  const alter = accidental ? '<alter>'+(accidental === 'b' ? -1 : 1)+'</alter>' : '';
  return '<pitch><step>'+step+'</step>'+alter+'<octave>'+Math.floor(midi/12-1)+'</octave></pitch>';
}

function rhythmXml(ticks, ppq) {
  for (const [index,type] of types.entries()) {
    const length = ppq*4/2**index;
    if (ticks === length) return '<type>'+type+'</type>';
    if (ticks === length*1.5) return '<type>'+type+'</type><dot/>';
    if (ticks === length*1.75) return '<type>'+type+'</type><dot/><dot/>';
  }
  return '';
}

function measuresOf(spec, header) {
  const {ppq,tempos} = header;
  let start = 0;
  let tempoIndex = 0;
  const measures = [];
  for (const [label,bars,meter] of spec.form) {
    const [top,bottom] = meter.split('/').map(Number);
    const size = top*4/bottom*ppq;
    assert.ok(Number.isInteger(size),'小节长度须能落在谱面 tick 网格');
    for (let bar = 0; bar < bars; bar++) {
      while (tempos[tempoIndex+1]?.ticks <= start) tempoIndex++;
      const {bpm,ticks} = tempos[tempoIndex];
      measures.push({start,end:start+size,top,bottom,label:bar === 0 ? label : null,bpm,tempoChange:ticks === start});
      start += size;
    }
  }
  return measures;
}

function staff(part, notes, measures, ppq, written, markTempo) {
  const transpose = written ? part.writtenTranspose : 0;
  const pitchMid = (part.range[0]+part.range[1])/2+transpose;
  const clef = pitchMid < 57 ? '<sign>F</sign><line>4</line>' : '<sign>G</sign><line>2</line>';
  let cursor = 0;
  let previousMeter = '';
  return measures.map(({start,end,top,bottom,label,bpm,tempoChange},index) => {
    const children = [];
    const meter = top+'/'+bottom;
    if (meter !== previousMeter) {
      children.push('<attributes>'+(index === 0 ? '<divisions>'+ppq+'</divisions>' : '')+
        '<time><beats>'+top+'</beats><beat-type>'+bottom+'</beat-type></time>'+
        (index === 0 ? '<clef>'+clef+'</clef>'+(transpose ? '<transpose><chromatic>'+(-transpose)+'</chromatic></transpose>' : '') : '')+
        '</attributes>');
      previousMeter = meter;
    }
    if (markTempo && label) children.push('<direction><direction-type><words>'+escape(label)+'</words></direction-type></direction>');
    if (tempoChange) children.push('<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>'+
      Number(bpm.toFixed(4))+'</per-minute></metronome></direction-type><sound tempo="'+Number(bpm.toFixed(9))+'"/></direction>');
    const rest = (from,to) => {
      const length = to-from;
      if (length <= 0) return;
      const full = from === start && to === end;
      children.push('<note><rest'+(full ? ' measure="yes"' : '')+'/><duration>'+length+'</duration>'+
        (full ? '' : rhythmXml(length,ppq))+'</note>');
    };
    let position = start;
    while (cursor < notes.length && notes[cursor].ticks < end) {
      const note = notes[cursor];
      const until = note.ticks+note.durationTicks;
      const onset = Math.max(start,note.ticks);
      const stop = Math.min(end,until);
      assert.ok(onset >= position,'当前谱面导出要求每条声部为单一音线');
      rest(position,onset);
      const ties = [note.ticks < start ? 'stop' : '', until > end ? 'start' : ''].filter(Boolean);
      const staccato = note.ticks >= start && note.articulation === 'short';
      const notation = ties.map(type => '<tied type="'+type+'"/>').join('')+
        (staccato ? '<articulations><staccato/></articulations>' : '');
      children.push('<note>'+pitchXml(note.midi+transpose)+'<duration>'+(stop-onset)+'</duration>'+
        ties.map(type => '<tie type="'+type+'"/>').join('')+rhythmXml(stop-onset,ppq)+
        (notation ? '<notations>'+notation+'</notations>' : '')+'</note>');
      position = stop;
      if (until > end) break;
      cursor++;
    }
    rest(position,end);
    return '<measure number="'+(index+1)+'">'+children.join('')+'</measure>';
  }).join('\n');
}

export function makeResearchScores(spec, parts, performance) {
  const {midi} = composeMusicV2(spec,{notated:true});
  const {ppq} = midi.header;
  const measures = measuresOf(spec, midi.header);
  const score = (selection,title,written = false) => {
    const rows = selection.map((part,index) => {
      const track = midi.tracks.find(track => track.name === part.id);
      return {name:part.name,id:'P'+(index+1),staff:staff(part,track.notes,measures,ppq,written,index === 0)};
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0">'+
      '<work><work-title>'+escape(title)+'</work-title></work><part-list>'+
      rows.map(row => '<score-part id="'+row.id+'"><part-name>'+escape(row.name)+'</part-name></score-part>').join('')+
      '</part-list>\n'+rows.map(row => '<part id="'+row.id+'">'+row.staff+'</part>').join('\n')+'</score-partwise>\n';
  };
  const families = [...new Set(parts.map(part => part.family))];
  const events = (performance?.midi ?? midi).toJSON();
  const partMidi = selection => {
    const names = new Set(selection.map(part => part.id));
    const result = new tone.Midi();
    result.fromJSON({...events,tracks:events.tracks.filter(track => names.has(track.name))});
    return encodeMidiV2(result);
  };
  return {
    full:score(parts,spec.title),
    groups:families.map((family,index) => {
      const selected = parts.filter(part => part.family === family);
      return {name:'group-'+(index+1), family, xml:score(selected,spec.title+' · '+family), midi:partMidi(selected)};
    }),
    parts:parts.map(part => ({name:part.id,xml:score([part],spec.title+' · '+part.name,true),midi:partMidi([part])}))
  };
}
