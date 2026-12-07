import test from 'node:test';
import assert from 'node:assert/strict';
import { LearningStore } from '../src/learning/store.js';
import { expressionQuestion, mutateExpression, classifyExpression, expressionSearch, localExpressionVerdict } from '../src/learning/expression.js';
import { judgeExpression } from '../desk/app/expression-judge.ts';
import { planFolioDay } from '../src/learning/course.js';
const at = (day, hour = 12) => +new Date(2026, 10, day, hour);
const source = { text:'follow up on', translation:'跟进', context:'I follow up on the invoice.',
  title:'Office', url:'https://example.org/office', type:'manual', kind:'表达' };

async function library() {
  let data = {};
  const store = new LearningStore({get:async () => structuredClone(data),
    set:async update => {data = structuredClone(update);}}, true);
  await store.capture(source, at(1));
  const load = async () => (await store.read()).records[0];
  const id = (await load()).id;
  const change = (data, now, grade) => store.mutate(state => mutateExpression(state, {cardId:id,...data}, now,undefined,grade));
  async function finish(options, now) {
    const card = await load();
    const question = expressionQuestion(card, options.scene);
    return change({operation:'finish', requestId:options.id, taskDue:card.expression.due, planned:true,
      draft:{question, firstAnswer:options.firstAnswer ?? options.answer, answer:options.answer,
        attemptedAt:now, hints:options.hints ?? [], second:options.second ?? false},
      result:options.result, judgedBy:options.judgedBy ?? 'local'}, now,
      options.judgedBy === 'ai' ? {question,answer:options.answer,verdict:options.result} : undefined);
  }
  return {load, change, finish, store};
}

test('expressive goals preserve the reading schedule, progress and optional notes', async () => {
  const {load,change,finish} = await library();
  const readingDue = (await load()).due;
  await change({operation:'goal', enabled:true, scene:'跟进发票'},at(2));
  assert.equal((await load()).expression.due, at(2,0));
  await finish({id:'cloze',answer:'follow up on',result:'correct'},at(2));
  const trained = await load();
  assert.equal(trained.expression.phase,'scene');
  assert.equal(trained.expression.due,at(5,0));
  assert.equal(trained.due,readingDue);
  await change({operation:'goal', enabled:false},at(3));
  assert.equal((await load()).expression.attempts.length,1);
  await change({operation:'goal', enabled:true},at(3));
  assert.equal((await load()).expression.due,at(5,0));
  assert.equal((await load()).expression.scene,'跟进发票');
});

test('a delayed check credits the original first attempt without changing its completion count', async () => {
  const {load,change,finish,store} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  const answer = 'Could you follow up on the invoice?';
  await finish({id:'written',answer,result:'pending'},at(5));
  const pending = (await load()).expression.attempts.at(-1);
  await change({operation:'check',attemptId:'written'},at(8),{answer,question:pending.question,verdict:'correct'});
  const checked = (await load()).expression;
  assert.equal(checked.attempts.length,2);
  assert.equal(checked.attempts[1].attemptedAt,at(5));
  assert.equal(checked.attempts[1].confirmedAt,at(5));
  assert.equal(checked.attempts[1].checkedAt,at(8));
  assert.equal(checked.due,at(12,0));
  await finish({id:'second',answer:'I follow up on the file.',scene:'跟进同事发的文件',result:'correct',judgedBy:'ai'},at(12));
  assert.equal((await load()).expression.due,+new Date(2026,11,12));
  const backup = await store.read();
  let data = {};
  const restored = new LearningStore({get:async () => structuredClone(data),set:async update => {data = structuredClone(update);}},true);
  await restored.importFolio(backup);
  assert.deepEqual((await restored.read()).records[0].expression, backup.records[0].expression);
});

test('the second try and advance practice cannot earn a planned independent success', async () => {
  const {load,change,finish} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  await finish({id:'written',firstAnswer:'I will email them.',answer:'Could you follow up on the invoice?',second:true,
    result:'correct',judgedBy:'ai'},at(5));
  const stored = await load();
  assert.equal(stored.expression.due,at(6,0));
  assert.equal(stored.expression.attempts.at(-1).firstAnswer,'I will email them.');
  await change({operation:'finish',planned:false,requestId:'extra',taskDue:stored.expression.due,
    draft:{question:expressionQuestion(stored),firstAnswer:'Could you follow up on the invoice?',
      answer:'Could you follow up on the invoice?',attemptedAt:at(5,14),hints:[],second:false},
    result:'correct',judgedBy:'ai'},at(5,14),{question:expressionQuestion(stored),answer:'Could you follow up on the invoice?',verdict:'correct'});
  assert.equal((await load()).expression.due,at(6,0));
});

test('cloze masks separated selections and detects a word form mistake', () => {
  const card = { ...source, text:'rule out', context:'They ruled that possibility out.',
    targetRanges:[{start:5,end:10},{start:28,end:31}] };
  const question = expressionQuestion(card);
  assert.equal(question.prompt,'They ______ that possibility ______.');
  assert.equal(question.expected,'ruled out');
  assert.equal(classifyExpression(question,'rule out').verdict,'form');
  assert.equal(classifyExpression(question,'ruled out').verdict,'correct');
});

test('search matches Chinese glosses and scenes, while real use remains a separate fact', async () => {
  const {load,change} = await library();
  await change({operation:'goal',enabled:true,scene:'采购催发票'},at(2));
  await change({operation:'use',requestId:'mail-2',scene:'工作邮件',sentence:'',independence:'unspecified'},at(2));
  const card = await load();
  assert.equal(expressionSearch(card,'跟进'),true);
  assert.equal(expressionSearch(card,'催发票'),true);
  assert.equal(expressionSearch(card,'follow up'),true);
  assert.equal(card.expression.uses[0].sentence,'');
  assert.equal(card.expression.uses[0].independence,'unspecified');
  assert.equal(card.expression.attempts.length,0);
});

test('free composition requires a system verdict and unanswered AI decisions preserve the schedule', async () => {
  const {load,change,finish} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  const answer = 'Could you follow up on the invoice?';
  await assert.rejects(finish({id:'written',answer,result:'correct',judgedBy:'manual'},at(5)), /系统|自动/);
  await finish({id:'written',answer,result:'pending',judgedBy:'local'},at(5));
  const written = (await load()).expression;
  assert.equal(written.attempts.at(-1).result,'pending');
  assert.equal(written.due,at(5,0));
  await assert.rejects(change({operation:'check',attemptId:'written',result:'correct',judgedBy:'ai'},at(8)), /系统|自动/);
  assert.equal((await load()).expression.due,at(5,0));
});

const connection = {provider:'deepseek', model:'example',secret:'test-secret'};
const response = (verdict, writtenEvidence = 'follow up on', sourceEvidence = 'follow up on') => new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({
  verdict,note:'这里使用正确。',writtenEvidence,sourceEvidence
})}}]}),{headers:{'Content-Type':'application/json'}});

test('system composition grading distinguishes objective errors, offline uncertainty and grounded AI', async () => {
  const {load,change,finish,store} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  const card = await load(), question = expressionQuestion(card);
  const input = {cardId:card.id,requestId:'draft',question,answer:'Could you follow up on the invoice?'};
  assert.equal(localExpressionVerdict(question,card.context).verdict,'wrong');
  assert.equal((await judgeExpression(input,()=>store.read(),()=>null)).verdict,'pending');
  assert.equal((await judgeExpression(input,()=>store.read(),()=>connection,async () => response('unsure'))).verdict,'pending');
  assert.equal((await judgeExpression(input,()=>store.read(),()=>connection,async () => {throw Error('offline');})).verdict,'pending');
  const grade = await judgeExpression(input,()=>store.read(),()=>connection,async () => response('correct'));
  assert.equal(grade.verdict,'correct');
  const attempt = {operation:'finish',planned:true,requestId:input.requestId,taskDue:card.expression.due,
    draft:{question,attemptedAt:at(5),answer:'I used another expression.',firstAnswer:'I used another expression.',hints:[],second:false}};
  await assert.rejects(change({...attempt,result:'correct',judgedBy:'ai'},at(5),grade),/系统判分/);
  assert.equal((await load()).expression.attempts.length,1);
  const restoredGrade = JSON.parse(JSON.stringify(grade));
  await change({...attempt,result:'correct',judgedBy:'ai',draft:{...attempt.draft,answer:input.answer,firstAnswer:input.answer}},at(5),restoredGrade);
  assert.equal((await load()).expression.attempts.at(-1).result,'correct');
});

test('AI feedback for an earlier sense is discarded if its question changes in flight', async () => {
  const {load,change,finish,store} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  const card = await load(), question = expressionQuestion(card);
  let release, requested;
  const remote = new Promise(resolve => {release = resolve;});
  const entered = new Promise(resolve => {requested = resolve;});
  const input = {cardId:card.id,requestId:'stale',question,answer:'Could you follow up on the invoice?'};
  const pending = judgeExpression(input,()=>store.read(),()=>connection,() => {requested();return remote;});
  await entered;
  await store.editMeaning({id:card.id,translation:'跟进后续',correctSense:true},at(5));
  release(response('correct'));
  await assert.rejects(pending,/已经变化/);
});

test('a legacy pending composition can be system-graded without rewriting completed manual history', async () => {
  const {load,change,finish,store} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  const answer = 'Could you follow up on the invoice?';
  await finish({id:'older',answer,result:'correct',judgedBy:'ai'},at(5));
  await finish({id:'waiting',answer:'Can we follow up on the invoice today?',result:'pending'},at(12));
  await store.mutate(state => {
    const value = state.records[0].expression;
    value.attempts[1].judgedBy = 'manual';
    value.attempts[2].judgedBy = 'manual';
    value.due = at(13,0);
  });
  const card = await load();
  const input = {cardId:card.id,attemptId:'waiting'};
  const offline = await judgeExpression(input,()=>store.read(),()=>null);
  assert.equal((await change({operation:'check',attemptId:'waiting'},at(16),offline)).state,'pending');
  assert.equal((await load()).expression.due,at(13,0));
  const judged = await judgeExpression(input,()=>store.read(),()=>connection,async () => response('correct'));
  await change({operation:'check',attemptId:'waiting'},at(17),judged);
  const updated = (await load()).expression.attempts;
  assert.equal(updated[1].judgedBy,'manual');
  assert.equal(updated[2].judgedBy,'ai');
  assert.equal(updated[2].confirmedAt,at(12));
  assert.equal(updated[2].checkedAt,at(17));
});

test('a confirmed pending expression yields its day slot until regraded', async () => {
  const {load,change,finish,store} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  await finish({id:'waiting',answer:'Can we follow up on it?',result:'pending'},at(5));
  const card = await load();
  assert.equal(card.expression.due,at(5,0));
  assert.equal(planFolioDay([{...card,due:at(20,0)}],5,at(6)).queue.some(item => item.expressionTask),false);
  await assert.rejects(finish({id:'duplicate-study',answer:'Can we follow up later?',result:'pending'},at(6)),/表达题已变化/);
  await store.mutate(state => {
    const attempts = state.records[0].expression.attempts;
    attempts.push({...attempts.at(-1),requestId:'legacy-later',attemptedAt:at(6),confirmedAt:at(6)});
  });
  const entry = card.expression.attempts.at(-1);
  await change({operation:'check',attemptId:'waiting'},at(8),{question:entry.question,answer:entry.answer,verdict:'correct'});
  assert.equal((await load()).expression.due,at(12,0));
});

test('AI correctness requires quoted evidence of the target expression', async () => {
  const {load,change,finish,store} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  const card = await load(), question = expressionQuestion(card);
  const input = {cardId:card.id,requestId:'evidence',question,answer:'We emailed Finance about it.'};
  const unsupported = await judgeExpression(input,()=>store.read(),()=>connection,async()=>response('correct','emailed Finance'));
  assert.equal(unsupported.verdict,'pending');
  const supported = await judgeExpression({...input,answer:'She followed up on it.'},()=>store.read(),()=>connection,
    async()=>response('correct','followed up on'));
  assert.equal(supported.verdict,'correct');
});

test('an equivalent historical answer can be continued without adding a second attempt', async () => {
  const {load,change,finish} = await library();
  await change({operation:'goal',enabled:true,scene:'跟进发票'},at(2));
  await finish({id:'first',answer:'follow up on',result:'correct'},at(2));
  const original = 'I emailed Finance again.';
  await finish({id:'waiting',answer:original,result:'pending'},at(5));
  const {question} = (await load()).expression.attempts.at(-1);
  await change({operation:'check',attemptId:'waiting'},at(8),{question,answer:original,verdict:'equivalent'});
  assert.equal((await load()).expression.attempts.at(-1).equivalent,true);
  assert.deepEqual(await change({operation:'check',attemptId:'waiting'},at(8)),{state:'duplicate',equivalent:true});
  const answer = 'I followed up on the invoice.';
  const amendment = {operation:'continue',attemptId:'waiting',draft:{question,answer,firstAnswer:original,second:true,attemptedAt:at(8),hints:[]}};
  const grade = {question,answer,verdict:'correct'};
  await change(amendment,at(8),grade);
  assert.equal((await change(amendment,at(8),grade)).state,'duplicate');
  const {attempts,due} = (await load()).expression;
  assert.equal(attempts.length,2);
  assert.equal(attempts[1].firstAnswer,original);
  assert.equal(attempts[1].attemptedAt,at(5));
  assert.equal(attempts[1].confirmedAt,at(5));
  assert.equal(attempts[1].continuedAt,at(8));
  assert.equal(attempts[1].second,true);
  assert.equal(due,at(6,0));
});
