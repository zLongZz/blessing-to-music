import { textUnits } from '../src/semantic-evidence.mjs';
import { speechScope } from './speech-evidence.mjs';

// Conservative vocabulary for explicit states. The full reading remains in `meaning`.
const words = {
  reluctance: ['舍不得', '不舍', '依依不舍'],
  tension: ['紧张', '忐忑', '局促'],
  worry: ['担心', '担忧', '不安', '焦虑'],
  ease: ['松快', '释然', '安心', '放心', '放下心来', '平静', '平静下来', '放松', '放松下来', '踏实', '松了口气', '松了一口气'],
  joy: ['开心', '高兴', '欢喜', '喜悦', '快乐'],
  sadness: ['难过', '难受', '伤心', '失落'],
  excitement: ['激动', '兴奋']
};
const categories = new Map(Object.entries(words).flatMap(([state, terms]) => terms.map(term => [term, state])));
const terms = [...categories.keys()].sort((a, b) => b.length - a.length).join('|');
const temporal = '一开始|刚开始|起初|最初|刚才|之前|先前|原先|原本|本来|当时|那时|那会儿|以前|昨天|现在|今天|后来|随后|接着|这会儿|此刻|这一刻|这时候';
const modifiers = `${temporal}|一下子|一时间|突然|终于|总算|渐渐|慢慢|变得|转而|觉得|感到|有些|有点儿?|特别|十分|很|真|挺|还|还是|才|就|也|已经|实在|心里`;
// Whole clauses only. An omitted subject may be supplied by an immediately preceding self-report.
const literalState = new RegExp(`^(?:(?:${temporal})){0,2}(我(?:们)?|)(?:(?:${modifiers})){0,6}(${terms})(?:了|起来|下来)?(?:呀|啊|啦)?$`, 'u');
const stateEnding = new RegExp(`(${terms})(?:了|起来|下来)?(?:呀|啊|啦)?$`, 'u');
const forward = /后来|随后|接着|现在|此刻|这会儿|这一刻|这时候|一下子|突然|终于|总算|慢慢|渐渐|转而|变得|才/u;
const onlyTime = new RegExp(`^(?:${temporal})$`, 'u');
const notAsserted = /希望|盼望|但愿|祝愿|祝你|愿你|假如|如果|要是|要不是|巴不得|说不定|会不会|能不能|可能会|将来|没想到会|并非|并未|从未|从没|不曾|谈不上|说不上|不是(?:说|很|有点|我|真的)?/u;
const attributed = /(?:说(?:过|道)?|告诉(?:我|你们|大家)|写道|念道|台词|留言|原话)[，,：:]/u;
const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const cite = ({quote, start, end, turn}) => ({quote, start, end, turn});

function direct(text, units, index) {
  const unit = units[index];
  const sentence = text.slice(0, unit.end).split(/[。！？!?；;\n]/u).at(-1);
  return speechScope(text, unit) === 'direct' && !notAsserted.test(sentence) && !attributed.test(sentence);
}

function stateFromQuote(quote) {
  const match = stateEnding.exec(quote);
  if (!match || /(?:不|没|没有|不算|不再|说不上)(?:那么|太|很|怎么)?$/u.test(quote.slice(0, match.index))) return null;
  return categories.get(match[1]);
}

function actorKey(actor) {
  return ['我', '本人', '讲述者', '说话人', '发言人'].includes(actor) ? '讲述者' : actor;
}

function observationsFor(item, units) {
  const seen = new Map();
  const heldSpans = (item.held ?? []).flatMap(e => e.evidence ?? []);
  const indexOf = span => {
    if (!span || !Number.isInteger(span.start) || !Number.isInteger(span.end) ||
        span.end <= span.start || item.text.slice(span.start, span.end) !== span.quote) return -1;
    return units.findIndex(u => u.start <= span.start && span.end <= u.end && u.turn === span.turn);
  };
  const make = (span, details) => {
    const index = indexOf(span);
    if (index < 0 || seen.has(index) || !direct(item.text, units, index)) return;
    seen.set(index, {sourceId:item.id, elementRef:null, actor:null, meaning:span.quote, state:null,
      evidence:cite(span), cause:null, ...details, index});
  };
  const validCause = span => {
    const index = indexOf(span);
    return index >= 0 && direct(item.text, units, index) ? cite(span) : null;
  };
  for (const e of item.elements ?? []) {
    for (const c of e.details?.claims?.emotion ?? []) {
      if (!c.evidence) continue;
      if (c.mode !== 'asserted' || c.time === 'future') {
        heldSpans.push(c.evidence);
        continue;
      }
      make(c.evidence, {elementRef:e.ref, actor:c.actor ?? null, meaning:c.meaning, basis:'语义情绪明细',
        state:stateFromQuote(c.evidence.quote),
        time:c.time, cause:validCause(c.cause)});
    }
  }
  for (const [index, unit] of units.entries()) {
    if (seen.has(index) || heldSpans.some(span => overlaps(unit, span))) continue;
    const match = literalState.exec(unit.quote);
    const element = item.elements?.find(e => e.path === 'emotion' && e.evidence?.some(span => indexOf(span) === index));
    if (!match && !element) continue;
    const prior = seen.get(index - 1);
    const actor = match?.[1] || element?.fieldEvidence?.actor?.quote ||
      (match && prior && prior.evidence.turn === unit.turn && forward.test(unit.quote) ? prior.actor : null);
    if (!element && !actor) continue;
    make(unit, {elementRef:element?.ref ?? null, actor, basis:element ? '语义情绪候选' : '字面自述',
      meaning:element?.meaning ?? unit.quote, state:match ? categories.get(match[2]) : stateFromQuote(unit.quote),
      cause:validCause(element?.fieldEvidence?.cause)});
  }
  return [...seen.values()].sort((a,b) => a.index - b.index);
}

function pair(item, units, first, last) {
  if (!first.actor || actorKey(first.actor) !== actorKey(last.actor) || !first.state || !last.state || first.state === last.state) return null;
  if (first.evidence.turn !== last.evidence.turn || (first.time === 'present' && last.time === 'past')) return null;
  const gap = item.text.slice(first.evidence.end, last.evidence.start);
  if (/[：:“”「」『』"\n]/u.test(gap)) return null;
  const pivot = last.cause && last.cause.start >= first.evidence.end && last.cause.end <= last.evidence.start ? last.cause : null;
  // With only literal statements, require the current or following sentence.
  if (!pivot && gap.split(/[。！？!?；;]/u).length > 2) return null;
  const finalClause = units[last.index].quote;
  const preceding = units[last.index - 1].quote;
  const clock = onlyTime.test(preceding) ? preceding + finalClause : finalClause;
  const nextDay = /昨天/u.test(units[first.index].quote) && /今天/u.test(clock);
  if (!forward.test(clock) && !nextDay && !pivot) return null;
  // A flashback may be mentioned after today's emotion without following it in time.
  if (/以前|之前|过去|当年|当时|那时候|那时|先前|原先|那会儿|昨天|刚才/u.test(clock) && !pivot) return null;
  const boundary = observation => ({...observation.evidence, meaning:observation.meaning, state:observation.state});
  return {id:`${item.id}:${first.evidence.start}-${last.evidence.start}`, sourceId:item.id,
    elementRef:last.elementRef ?? first.elementRef, actor:actorKey(first.actor), before:boundary(first), pivot, after:boundary(last)};
}

/** Interpret a source-local change only when two distinct, factual states have a shared subject and an ordered link. */
export function collectEmotionTurns(analysis) {
  const turns = [], observations = [];
  for (const item of analysis.items) {
    const units = textUnits(item.text);
    const states = observationsFor(item, units);
    for (const [index, observation] of states.entries()) {
      const {index:unitIndex, ...record} = observation;
      observations.push(record);
      if (index > 0) {
        const turn = pair(item, units, states[index - 1], observation);
        if (turn) turns.push(turn);
      }
    }
  }
  return {turns, observations};
}
