// Validation is performed before emotion material is derived. A source hash is
// a consistency check, not a signature. Older analyses retain span checks.
import {addBlessingRoles} from './contextual-semantics.mjs';
import {interactionScopes} from './intent-boundaries.mjs';
import assert from 'node:assert/strict';
import {anchor, digest, textUnits} from '../src/semantic-evidence.mjs';

export function savedBrief(analysis, brief = {}, config = {}) {
  const research = analysis?.arrangementMode === 'research' || analysis?.blessingSchema != null ||
    config.task === 'blessing' || (!Object.keys(brief).length && (config.scene !== undefined || config.purpose !== undefined));
  if (!research && brief.research === undefined) return brief;
  assert.ok(!['baseSpec','tracks','maxGroups','placements','protectedSections'].some(k=>brief[k]!==undefined),
    '科研编排不支持既有整谱或传统编排选项，请从原文使用传统编排配置生成对应分析');
  if (brief.research === undefined) return {...brief,research:{}};
  assert.ok(brief.research && typeof brief.research === 'object' && !Array.isArray(brief.research),'research 须为配置对象');
  return brief;
}

const same=(x,y)=>x.start===y.start && x.end===y.end && x.turn===y.turn && x.quote===y.quote;
export function validateAnalysis(analysis) {
  const ids=new Set();
  for (const item of analysis.items) {
    const requireValid=(condition,why)=>assert.ok(condition,'分析 '+item.id+' 的'+why+'，请从原文重新分析');
    requireValid(typeof item.id==='string' && item.id.trim() && !ids.has(item.id),'来源编号无效或重复');
    ids.add(item.id);
    requireValid(typeof item.text==='string' && item.text.trim(),'原文缺失');
    const hash=digest(item.text);
    if ('sourceDigest' in item) requireValid(hash===item.sourceDigest,'原文摘要不符');
    const units=textUnits(item.text);
    function check(span) {
      let located;
      try { located=anchor(item.text,units,span); } catch { /* report the source identifier only */ }
      requireValid(located && same(located,span),'引文、位置或发言轮次不符');
    }
    requireValid(Array.isArray(item.elements),'候选缺失');
    for (const [ref,e] of item.elements.entries()) {
      requireValid(e?.ref===ref && Array.isArray(e.evidence) && Array.isArray(e.scoreEvidence),'候选编号或证据缺失');
      requireValid(!('evidenceReview' in e) || e.evidenceReview?.verdict==='supported','证据未经读解接受');
      if (e.source==='婚礼题库读解' && e.archiveDigest!==undefined) requireValid(hash===e.archiveDigest,'题库摘要不符');
      for (const span of [...e.evidence,...Object.values(e.fieldEvidence??{})]) check(span);
      for (const span of e.scoreEvidence) {
        check(span);
        requireValid(e.evidence.some(q=>same(q,span)),'入谱引文脱离候选');
      }
      requireValid(!e.operation || e.scoreEvidence.length,'可编谱候选缺少引文');
    }
    requireValid(item.selected===null || (Number.isSafeInteger(item.selected) && item.elements[item.selected]?.operation),'选择编号无效');
    const intent=item.blessingIntent;
    requireValid(['explicit','contextual','unconfirmed'].includes(intent?.status) && Array.isArray(intent.evidence),'祝福判断缺失');
    requireValid((intent.status==='unconfirmed')===(intent.evidence.length===0),'祝福判断与引文冲突');
    // Re-evaluate only scopes of previously accepted evidence. Do not add new
    // acts to a saved reading or promote a withheld source.
    if (intent.status!=='unconfirmed') {
      const checked=addBlessingRoles({...item,elements:item.elements.map(e=>({...e,evidence:e.scoreEvidence}))});
      requireValid(checked.blessingIntent.status!=='unconfirmed','祝福归属或撤回条件已失效');
      for (const e of item.elements)
        requireValid(checked.elements[e.ref].scoreEvidence.length===e.scoreEvidence.length,'引文跨越有效发言范围或已被撤回');
    }
    for(const event of intent.evidence) {
      check(event.quote);
      const element=item.elements[event.ref];
      requireValid(Number.isSafeInteger(event.ref) && element && element.blessingRole===event.role &&
        element.scoreEvidence.some(q=>same(q,event.quote)),'判断与所引证据不符');
    }
  }
  if(analysis.selection?.ids) assert.deepEqual([...ids].sort(),[...analysis.selection.ids].sort(),'来源编号与抽样记录不符，请从原文重新分析');
  return analysis;
}

// A speaker's emotional sequence cannot borrow the qualification of another.
export function scopedEmotionEvidence(analysis,evidence) {
  const scopes=new Map();
  for (const i of analysis.items) {
    const scope=interactionScopes(i.text,textUnits(i.text));
    const allowed=new Set(i.blessingIntent.evidence.map(e=>scope(e.quote)));
    scopes.set(i.id,({before,pivot,after})=>{
      const k=scope(before);
      return k!==null && allowed.has(k) && k===scope(after) && (!pivot || scope(pivot)===k);
    });
  }
  return {...evidence,turns:evidence.turns.filter(t=>scopes.get(t.sourceId)?.(t))};
}
