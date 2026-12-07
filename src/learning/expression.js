import { afterLocalDays, localDate, sameEnglish, usesTarget } from './course.js';

const phases = ['cloze', 'form', 'scene'];
const hints = ['initial', 'answer'];
const results = ['correct', 'wrong', 'form', 'pending'];
const judges = ['local', 'manual', 'ai'];
const independence = ['independent', 'looked-up', 'unspecified'];
const day = 86400000;
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const time = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
const invalid = message => { throw Error(message); };
const bounded = (value, max, label, required = false) => {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) invalid(label);
  return value.trim();
};

function questionFields(raw) {
  if (!raw || !phases.includes(raw.phase)) invalid('表达题面无效。');
  return { phase:raw.phase, scene:bounded(raw.scene,1600,'使用场景无效。'),
    prompt:bounded(raw.prompt,2500,'表达题面无效。',true), expected:bounded(raw.expected,600,'目标词形无效。',true),
    term:bounded(raw.term,600,'目标表达无效。',true), context:bounded(raw.context,2000,'表达原句无效。',true),
    url:bounded(raw.url,4096,'表达出处无效。'), translation:bounded(raw.translation,12000,'表达释义无效。',true) };
}

function draftFields(raw) {
  if (!raw || typeof raw.second !== 'boolean' || !time(raw.attemptedAt) || !Array.isArray(raw.hints) ||
      raw.hints.length > 2 || !raw.hints.every((item, index) => item === hints[index])) invalid('表达答题记录无效。');
  const answer = bounded(raw.answer,1600,'作答太长。');
  const firstAnswer = bounded(raw.firstAnswer,1600,'首答太长。');
  if ((!raw.second && firstAnswer !== answer) || (raw.second && !firstAnswer)) invalid('首答和再次作答不一致。');
  return { question:questionFields(raw.question), answer, firstAnswer, attemptedAt:raw.attemptedAt,
    hints:[...raw.hints], second:raw.second };
}

function attemptFields(raw) {
  if (!raw || !results.includes(raw.result) || !judges.includes(raw.judgedBy) || !time(raw.confirmedAt) ||
      raw.confirmedAt < raw.attemptedAt || typeof raw.planned !== 'boolean' ||
      (raw.checkedAt !== undefined && (!time(raw.checkedAt) || raw.checkedAt < raw.confirmedAt || raw.result === 'pending')) ||
      (raw.continuedAt !== undefined && (!raw.second || !time(raw.continuedAt) || raw.continuedAt < raw.confirmedAt)))
    invalid('表达练习记录无效。');
  return {...draftFields(raw), requestId:requestId(raw.requestId), result:raw.result, judgedBy:raw.judgedBy,
    planned:raw.planned, confirmedAt:raw.confirmedAt, ...(raw.checkedAt !== undefined && {checkedAt:raw.checkedAt}),
    ...(raw.needsReview === true && {needsReview:true}), ...(raw.equivalent === true && {equivalent:true}),
    ...(raw.continuedAt !== undefined && {continuedAt:raw.continuedAt})};
}

function useFields(raw) {
  if (!raw || !time(raw.at) || !independence.includes(raw.independence)) invalid('实际使用记录无效。');
  return {requestId:requestId(raw.requestId), at:raw.at, independence:raw.independence,
    scene:bounded(raw.scene,1600,'请填写实际用到这个表达的场景。',true), sentence:bounded(raw.sentence,1600,'摘录句子太长。')};
}

const requestId = value => bounded(value, 70, '操作编号无效。', true);

export function expressionFields(raw) {
  const value = raw.expression;
  if (value === undefined) return {};
  if (!value || typeof value.enabled !== 'boolean' || !time(value.due) || !phases.includes(value.phase) ||
      !Array.isArray(value.attempts) || value.attempts.length > 1000 || !Array.isArray(value.uses) || value.uses.length > 1000)
    invalid('表达进度格式无效。');
  const attempts = value.attempts.map(attemptFields), uses = value.uses.map(useFields);
  if (new Set(attempts.map(attempt => attempt.requestId)).size !== attempts.length ||
      new Set(uses.map(use => use.requestId)).size !== uses.length) invalid('表达历史中的操作编号重复。');
  return {expression:{enabled:value.enabled, scene:bounded(value.scene,1600,'使用场景无效。'), due:value.due,
    phase:value.phase, attempts, uses}};
}

export function expressionComparisonFields(raw) {
  const value = raw.expressionComparisons;
  if (value === undefined) return {};
  if (!Array.isArray(value) || value.length > 3000) invalid('易混词对照记录格式无效。');
  const expressionComparisons = value.map(record => {
    if (!record || !time(record.at) || typeof record.correct !== 'boolean' || !Array.isArray(record.items) || record.items.length !== 2)
      invalid('易混词对照记录无效。');
    const items = record.items.map(item => ({cardId:requestId(item?.cardId),question:questionFields(item?.question),
      answer:bounded(item?.answer,1600,'作答太长。',true)}));
    if (items[0].cardId === items[1].cardId || items.some(item => item.question.phase !== 'cloze') ||
        record.correct !== items.every(item => sameEnglish(item.answer,item.question.expected))) invalid('易混词对照结果无效。');
    return {requestId:requestId(record.requestId),at:record.at,items,correct:record.correct};
  });
  if (new Set(expressionComparisons.map(record => record.requestId)).size !== expressionComparisons.length)
    invalid('易混词对照中的操作编号重复。');
  return {expressionComparisons};
}

/** @param {string[]} terms */
function targetPattern(terms) {
  const choices = [...new Set(terms.filter(Boolean))].sort((a,b) => b.length-a.length)
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  return choices.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${choices.join('|')})(?![\\p{L}\\p{N}_])`, 'giu') : null;
}

function sourceSelection(source, target) {
  const context = source.context;
  if (!context) return [];
  const saved = source.targetRanges;
  if (Array.isArray(saved) && saved.length && saved.every(({start,end},i) => Number.isInteger(start) &&
      Number.isInteger(end) && start >= (saved[i-1]?.end ?? 0) && end > start && end <= context.length)) return saved;
  const captured = source.sourceText ?? source.text;
  const pattern = targetPattern([captured,target]);
  return pattern ? [...context.matchAll(pattern)].map(match => ({start:match.index,end:match.index+match[0].length})) : [];
}

function cover(context, spans, replacement = '______') {
  let end = 0, masked = '';
  for (const span of spans) {
    masked += context.slice(end,span.start) + replacement;
    end = span.end;
  }
  return masked + context.slice(end);
}

/** @param {string} [scene] */
export function expressionQuestion(card, scene) {
  // A retained exact source takes precedence over a bare form supplied by a dictionary.
  const samples = [card,...(card.encounters ?? [])].filter(source => source.contextStatus !== 'incomplete' &&
    !card.meaningIssues?.some(issue => issue.resolvedAt === undefined && issue.context === source.context && issue.url === source.url));
  let source;
  let spans = [];
  for (const sample of samples) {
    spans = sourceSelection(sample,card.text);
    if (spans.length) { source = sample; break; }
  }
  if (!source) return undefined;
  const rawScene = scene ?? (card.expression?.scene || card.memo?.scene || '');
  const observed = spans.map(span => source.context.slice(span.start,span.end));
  const captured = source.sourceText ?? source.text;
  const expected = source.targetRanges ? observed.join(' ') : observed.find(term => sameEnglish(term,captured)) ?? observed[0];
  const [verb,...rest] = card.text.split(/\s+/);
  const variations = [verb+'s',verb+'es',verb+'ed',verb+'ing',verb.replace(/e$/i,'')+'ed',verb.replace(/e$/i,'')+'ing'];
  const pattern = targetPattern([card.text,expected,...variations.map(form => [form,...rest].join(' '))]);
  const maskedScene = pattern ? rawScene.replace(pattern,'______') : rawScene;
  const wantsScene = card.expression?.phase === 'scene';
  const changed = maskedScene !== rawScene;
  const usableScene = !changed || maskedScene.replace(/[_\s\p{P}]/gu,'').length >= 3;
  const phase = wantsScene && usableScene ? 'scene' : card.expression?.phase === 'form' ? 'form' : 'cloze';
  const scenePrompt = maskedScene.trim() || '写下想使用这个表达的场景';
  const form = expected.split(' ')[0];
  const formSpans = phase === 'form' ? sourceSelection({context:source.context,text:form},form) : spans;
  return {phase, scene:wantsScene ? rawScene : '', prompt:phase === 'scene' ? scenePrompt : cover(source.context,formSpans),
    expected:phase === 'form' ? form : expected, term:card.text, context:source.context, url:source.url, translation:card.translation};
}

function forms(word) {
  const bare = word.replace(/(?:ing|ed|es|s)$/iu, '');
  const families = [word,bare,bare+'e',bare.replace(/([a-z])\1$/i,'$1'),bare.replace(/i$/i,'y')];
  return families.filter(form => form.length >= 2);
}

function likelySameForm(written, expected) {
  const parts = normalize(written).split(' '), key = normalize(expected).split(' ');
  return parts.length === key.length && parts.every((word,index) => word === key[index] ||
    forms(word).some(form => forms(key[index]).includes(form)));
}

export function hasExpressionTarget(question, written) {
  const answer = normalize(written).match(/[a-z]+(?:['’][a-z]+)?/g) ?? [];
  return [question.term,question.expected].some(target => {
    if (usesTarget(written,target)) return true;
    const [lead,...rest] = normalize(target).split(' ');
    return answer.some((word,index) => {
      if (!forms(word).some(form => forms(lead).includes(form))) return false;
      if (!rest.length) return true;
      const tail = answer.slice(index+1);
      return tail.some((_,start) => rest.every((part,offset) => tail[start+offset] === part));
    });
  });
}

export function classifyExpression(question, written) {
  if (question.phase === 'scene') {
    if (sameEnglish(written,question.context)) return {verdict:'copied'};
    return {verdict:hasExpressionTarget(question,written) ? 'review' : 'missing'};
  }
  if (sameEnglish(written,question.expected)) return {verdict:'correct'};
  if (written && (sameEnglish(written,question.term) || likelySameForm(written,question.expected))) return {verdict:'form'};
  return {verdict:'wrong'};
}

export function localExpressionVerdict(question, answer) {
  const match = classifyExpression(question,answer).verdict;
  if (question.phase !== 'scene') return {verdict:match, note:match === 'correct' ? '写法正确。' :
    match === 'form' ? `搭配想对了，原句需要 ${question.expected}。` : `这处原句用的是 ${question.expected}。`};
  if (!answer.trim()) return {verdict:'wrong',note:`这次先回看 ${question.expected}。`};
  if (match === 'copied') return {verdict:'wrong',note:'这句与原句相同。下次请用自己的场景另写一句。'};
  if (!/[a-z]/i.test(answer.normalize('NFKC'))) return {verdict:'wrong',note:'这次没有写出英文句子。'};
  return {verdict:'pending',note:'这个句子的语义和搭配需要系统进一步核对。'};
}

export function expressionSearch(card, query) {
  const needle = normalize(query);
  return !needle || [card.text,card.translation,card.expression?.scene,card.memo?.scene,
    ...(card.expression?.uses ?? []).map(use => use.scene)].some(value => typeof value === 'string' && normalize(value).includes(needle));
}

export function comparisonQuestion(card) {
  return !card.pendingMeaning && !card.waitingForSource ? expressionQuestion({...card,expression:undefined}) : undefined;
}

export function expressionRelatedCards(card, cards) {
  const parts = normalize(card.text).match(/[a-z]+(?:['’][a-z]+)?/g) ?? [];
  if (!parts.length) return [];
  return cards.filter(other => {
    if (other.id === card.id || other.pendingMeaning) return false;
    const tokens = normalize(other.text).match(/[a-z]+(?:['’][a-z]+)?/g) ?? [];
    return parts.length > 1 ? tokens.length === 1 && parts.includes(tokens[0]) : tokens.length > 1 && tokens.includes(parts[0]);
  });
}

export function dailyExpressionEntry(card, date) {
  const attempt = card.expression?.attempts.findLast(attempt => attempt.planned && localDate(attempt.confirmedAt) === date);
  if (!attempt) return undefined;
  const outcome = independentExpression(attempt) ? 'independent' : attempt.result === 'wrong' ? 'forgot' : 'hint';
  return { at:attempt.confirmedAt, outcome, expression:true };
}

export function hasPendingExpression(card) {
  return card.expression?.attempts.some(attempt => attempt.planned && attempt.result === 'pending' && !attempt.needsReview) ?? false;
}

export function independentExpression(attempt) {
  return attempt.result === 'correct' && !attempt.needsReview && !attempt.second && !attempt.hints.length;
}

export function invalidateExpression(card, now, source = undefined) {
  const value = card.expression;
  if (!value) return;
  let changed = !source;
  for (const attempt of value.attempts) {
    if (!source || (attempt.question.context === source.context && attempt.question.url === source.url)) {
      attempt.needsReview = true;
      changed = true;
    }
  }
  if (!changed) return;
  const usable = value.attempts.findLast(attempt => attempt.planned && !attempt.needsReview && attempt.result !== 'pending');
  if (usable) nextExpression(value,usable);
  else Object.assign(value,{phase:'cloze',due:afterLocalDays(now,1)});
}

function nextExpression(value, attempt) {
  const phase = attempt.question.phase;
  if (!independentExpression(attempt)) {
    value.phase = attempt.result === 'form' || phase === 'form' ? 'form' : phase;
    value.due = afterLocalDays(attempt.confirmedAt,1);
    return;
  }
  value.phase = 'scene';
  if (phase !== 'scene') {
    value.due = afterLocalDays(attempt.attemptedAt,3);
    return;
  }
  const previous = value.attempts.some(prior => prior !== attempt && prior.planned && prior.question.phase === 'scene' &&
    independentExpression(prior) && normalize(prior.question.scene) !== normalize(attempt.question.scene) &&
    localDate(prior.attemptedAt) !== localDate(attempt.attemptedAt) && attempt.attemptedAt - prior.attemptedAt >= 7 * day);
  value.due = afterLocalDays(attempt.attemptedAt,previous ? 30 : 7);
}

function systemResult(draft, supplied, grade) {
  const { verdict } = localExpressionVerdict(draft.question,draft.answer);
  let result = verdict, judgedBy = 'local';
  if (verdict === 'pending' && grade && grade.answer === draft.answer &&
      JSON.stringify(grade.question) === JSON.stringify(draft.question) && ['correct','wrong','form','equivalent'].includes(grade.verdict)) {
    result = grade.verdict === 'equivalent' ? 'wrong' : grade.verdict;
    judgedBy = 'ai';
  }
  if ((supplied.result !== undefined && supplied.result !== result) ||
      (supplied.judgedBy !== undefined && supplied.judgedBy !== judgedBy)) invalid('判分结果已变化，请重新获取系统判分。');
  return {result,judgedBy,...(judgedBy === 'ai' && grade?.verdict === 'equivalent' && {equivalent:true})};
}

function rescheduleCheckedExpression(value, attempt) {
  if (attempt.planned && attempt.result !== 'pending' && !value.attempts.some(item => item.planned && !item.needsReview &&
      item.result !== 'pending' && item.confirmedAt > attempt.confirmedAt)) nextExpression(value,attempt);
}

/** Called inside the LearningStore write queue.
 * @param {(state:any, card:any, now:number)=>boolean} [eligible] validates the desktop's active task in the same transaction.
 * @param {{answer:string,question:object,verdict:string}} [grade] is the system's judgment for this exact answer and question.
 */
export function mutateExpression(state, input, now = Date.now(), eligible, grade) {
  if (!input || !time(now)) invalid('表达操作格式无效。');
  if (input.operation === 'compare') {
    const id = requestId(input.requestId);
    const previous = state.expressionComparisons?.find(record => record.requestId === id);
    if (previous) return {state:'duplicate',correct:previous.correct};
    if (!Array.isArray(input.items) || input.items.length !== 2 || input.items[0]?.cardId === input.items[1]?.cardId)
      invalid('请选择两个不同的义项。');
    const items = input.items.map(item => {
      const card = state.records.find(row => row.id === item?.cardId);
      const question = card && comparisonQuestion(card);
      if (!question || JSON.stringify(question) !== JSON.stringify(questionFields(item?.question)))
        invalid('一个对照义项的原句或词义已变化，请重新选择。');
      return {cardId:card.id,question,answer:bounded(item.answer,1600,'请填写两个空格。',true)};
    });
    const correct = items.every(item => sameEnglish(item.answer,item.question.expected));
    state.expressionComparisons = [...(state.expressionComparisons ?? []),{requestId:id,at:now,items,correct}];
    return {state:'saved',correct};
  }
  if (input.operation === 'batch-goals') {
    if (!Array.isArray(input.cardIds) || !input.cardIds.length || input.cardIds.length > 3000) invalid('请选择要练的义项。');
    for (const cardId of new Set(input.cardIds)) mutateExpression(state,{operation:'goal',cardId,enabled:true},now);
    return {state:'saved'};
  }
  const card = state.records.find(row => row.id === input.cardId && !row.pendingMeaning);
  if (!card) invalid('这个义项已变化，请重新打开表达卡。');
  const value = card.expression ?? {enabled:false,scene:'',due:afterLocalDays(now,0),phase:'cloze',attempts:[],uses:[]};
  if (input.operation === 'goal') {
    if (typeof input.enabled !== 'boolean') invalid('表达目标设置无效。');
    if (input.scene !== undefined) value.scene = bounded(input.scene,1600,'使用场景太长。');
    value.enabled = input.enabled;
    card.expression = value;
    return {state:'saved'};
  }
  if (input.operation === 'use') {
    const use = useFields({...input,at:now});
    if (value.uses.some(hit => hit.requestId === use.requestId)) return {state:'duplicate'};
    value.uses.push(use);
    card.expression = value;
    return {state:'saved'};
  }
  if (input.operation === 'check' || input.operation === 'continue') {
    const attempt = value.attempts.find(item => item.requestId === input.attemptId);
    if (!attempt || attempt.needsReview) invalid('这条造句待核对的依据已变化，请重新打开表达卡。');
    if (input.operation === 'continue') {
      const draft = draftFields(input.draft);
      if (attempt.second && attempt.continuedAt === draft.attemptedAt && attempt.answer === draft.answer) return {state:'duplicate'};
      if (!attempt.equivalent || attempt.second || !draft.second || !draft.answer || draft.attemptedAt < attempt.confirmedAt ||
          draft.attemptedAt > now || draft.firstAnswer !== attempt.firstAnswer ||
          JSON.stringify(draft.question) !== JSON.stringify(attempt.question)) invalid('这条造句已经变化，请重新打开后续答。');
      const judgment = systemResult(draft,input,grade);
      Object.assign(attempt,{...judgment,answer:draft.answer,second:true,continuedAt:draft.attemptedAt,
        hints:hints.slice(0,Math.max(draft.hints.length,attempt.hints.length))});
      if (judgment.result === 'pending') delete attempt.checkedAt;
      else attempt.checkedAt = now;
      rescheduleCheckedExpression(value,attempt);
      return {state:'saved',...judgment};
    }
    if (attempt.checkedAt !== undefined) return {state:'duplicate',equivalent:attempt.equivalent === true && !attempt.second};
    if (attempt.result !== 'pending') invalid('这条造句已核对。');
    const judgment = systemResult(attempt,input,grade);
    if (judgment.result === 'pending') return {state:'pending'};
    Object.assign(attempt,{...judgment,checkedAt:now});
    rescheduleCheckedExpression(value,attempt);
    return {state:'saved',...judgment,equivalent:attempt.equivalent === true && !attempt.second};
  }
  if (input.operation !== 'finish' || typeof input.planned !== 'boolean') invalid('未知表达操作。');
  const id = requestId(input.requestId);
  if (value.attempts.some(attempt => attempt.requestId === id)) return {state:'duplicate'};
  if (input.planned && (!value.enabled || !card.learning || value.due !== input.taskDue || value.due > now ||
      hasPendingExpression(card) || dailyExpressionEntry(card,localDate(now)) || (eligible && !eligible(state,card,now))))
    invalid('今日表达题已变化，请重新打开日课。');
  const draft = draftFields(input.draft);
  if (draft.attemptedAt > now) invalid('作答时刻无效。');
  const current = expressionQuestion(card,draft.question.scene);
  if (!current || JSON.stringify(current) !== JSON.stringify(draft.question)) invalid('表达题的原句或词义已变化，请重新打开。');
  if (current.phase === 'scene' && !current.scene && draft.answer) invalid('请先为造句填写使用场景。');
  const judgment = systemResult(draft,input,grade);
  const attempt = {...draft,requestId:id,...judgment,planned:input.planned,confirmedAt:now};
  value.attempts.push(attempt);
  if (attempt.planned && attempt.result !== 'pending') nextExpression(value,attempt);
  card.expression = value;
  return {state:'saved',...judgment};
}
