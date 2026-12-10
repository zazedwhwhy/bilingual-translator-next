import { comparisonQuestion, expressionQuestion, expressionRelatedCards, independentExpression, localExpressionVerdict } from "../../src/learning/expression.js";
import { localDate } from "../../src/learning/course.js";
import { ipcErrorMessage } from "./api.ts";
import type { ExpressionGrade } from "./expression-judge.ts";
import type { Card, ExpressionAnswer, ExpressionAttempt, ExpressionComparison, ExpressionHint, ExpressionIndependence,
  ExpressionQuestion, ExpressionResult, MeaningJudge } from "./model.ts";

type ElementFactory = <K extends keyof HTMLElementTagNameMap>(tag:K, cls?:string, content?:string) => HTMLElementTagNameMap[K];
type Hooks = {
  el:ElementFactory;
  action:(text:string, fn:()=>unknown, cls?:string)=>HTMLButtonElement;
  actions:(...children:HTMLElement[])=>HTMLElement;
  label:(text:string, control:HTMLElement)=>HTMLLabelElement;
  start:(title:string)=>void;
  body:HTMLElement;
  request:(command:string, data:unknown)=>Promise<unknown>;
  refresh:()=>Promise<void>;
  source:(url:string)=>HTMLElement;
  cards:()=>Card[];
};
type Feedback = {version:2; result:ExpressionResult; judge:Exclude<MeaningJudge,"manual">; text:string;
  equivalent?:true; grade?:ExpressionGrade};
type Draft = {requestId:string; due?:number; question:ExpressionQuestion; answer:string; firstAnswer:string; hints:ExpressionHint[];
  second:boolean; attemptedAt?:number; response?:Feedback; compared?:boolean};
const phaseNames = {cloze:"原句挖空",form:"词形回练",scene:"用在自己的场景里"};
const resultLabels = {correct:"答对",wrong:"需要再练",form:"词形需要再练",pending:"待判分"};
const livedNames = {independent:"自己想起","looked-up":"查过后用上",unspecified:"使用经历"};
const storeKey = "folio.expressionDraft.v1";

function readDrafts() {
  return JSON.parse(localStorage.getItem(storeKey) ?? "{}") as Record<string,Draft>;
}

export function resumeExpressionId(queue:Card[]) {
  const drafts = readDrafts();
  return queue.find(card => card.expressionTask && drafts[card.id + ":planned"]?.due === card.expression?.due)?.id;
}

function dateLabel(at:number) {
  return new Date(at).toLocaleDateString("zh-CN",{month:"long",day:"numeric"});
}

export function expressionStatus(entry:ExpressionAttempt) {
  if (entry.needsReview) return "依据待核实";
  if (entry.result === "pending") return "待系统判分";
  if (entry.equivalent && !entry.second) return "意思相近 · 可再试目标表达";
  if (entry.result === "form") return "词形待练";
  if (entry.result === "wrong") return "还没用对";
  if (entry.hints.includes("answer")) return "看过答案后用对";
  if (entry.hints.includes("initial")) return "首字母提示后想起";
  if (entry.second) return "第二次才想起";
  return entry.question.phase === "scene" ? "首答独立用对" : "独立还原";
}

export function pendingExpressionEntries(card:Card) {
  return card.expression?.attempts.filter(entry => !entry.needsReview && (entry.result === "pending" ||
    (entry.equivalent && !entry.second))) ?? [];
}

function field(hooks:Hooks, value = "", multiline = false) {
  const control = multiline ? hooks.el("textarea") : hooks.el("input");
  control.value = value;
  control.maxLength = 1600;
  return control;
}

export function expressionGoal(card:Card, hooks:Hooks) {
  const {el, action, start, body} = hooks;
  const value = card.expression;
  const panel = el("div","lesson-line");
  panel.append(action(value?.enabled ? "表达目标与场景" : "我想会用", () => openExpressionGoal(card,hooks),"minor"));
  if (value?.enabled) {
    panel.append(el("p","small",`${phaseNames[value.phase]} · ${dateLabel(value.due)}`),
      action("提前加练",() => openExpressionLesson(card,hooks),"minor"));
  }
  panel.append(action("我用到了",()=>expressionUse(card,hooks),"minor"));
  panel.append(action(/\s/.test(card.text) ? "查看组成词卡" : "查看包含它的搭配",() => {
    const matches = expressionRelatedCards(card,hooks.cards()) as Card[];
    start(/\s/.test(card.text) ? "组成词卡" : "包含这个词的搭配");
    if (!matches.length) body.append(el("p","small","表达库里还没有对应的义项。"));
    for (const match of matches) body.append(action(`${match.text} · ${match.translation}`,()=>openExpressionCard(match,hooks),"outline"));
  },"minor"));
  const pending = pendingExpressionEntries(card);
  if (pending.length) {
    panel.append(action(`待判或待补答的造句 · ${pending.length} 条`,()=>pendingExpressions(card,pending,hooks),"minor"));
  }
  return panel;
}

export function openExpressionGoal(card:Card, hooks:Hooks) {
  const {el,action,actions,label,refresh,start,body,request} = hooks;
  const scene = field(hooks,card.expression?.scene || card.memo?.scene);
  async function save(enabled:boolean) {
    await request("expression",{operation:"goal",cardId:card.id,enabled,...(enabled && {scene:scene.value})});
    (body.closest("dialog") as HTMLDialogElement).close();
    await refresh();
  }
  start("我想会用");
  body.append(el("h3","",card.text),el("p","small",card.translation),label("使用场景（可选）",scene),
    actions(action("保存表达目标",()=>save(true),"solid"),
      ...(card.expression?.enabled ? [action("停止表达排期",()=>save(false),"minor")] : [])));
}

export function openExpressionCard(card:Card, hooks:Hooks) {
  const {start,el,body,source} = hooks;
  start("表达卡");
  body.append(el("h3","",card.text),el("p","",card.translation),el("p","quote",card.context));
  if (card.url) body.append(source(card.url));
  body.append(expressionGoal(card,hooks));
}

function expressionUse(card:Card, hooks:Hooks) {
  const {start, el, action, label, body, request, refresh} = hooks;
  const scene = field(hooks), sentence = field(hooks,"",true);
  const method = el("select");
  for (const id of ["unspecified","independent","looked-up"] as ExpressionIndependence[]) {
    const option = el("option","",id === "unspecified" ? "只记使用经历" : livedNames[id]);
    option.value = id;
    method.append(option);
  }
  const requestId = crypto.randomUUID();
  start("我用到了");
  scene.placeholder = "例如工作邮件";
  body.append(el("h3","",card.text),label("在哪里用到",scene),label("自己摘下的句子（可选）",sentence),label("怎样想起来",method),
    action("保存使用记录",async () => {
      await request("expression",{operation:"use",cardId:card.id,requestId,scene:scene.value,
        sentence:sentence.value,independence:method.value});
      (body.closest("dialog") as HTMLDialogElement).close();
      await refresh();
    },"solid"));
}

export function pendingExpressions(card:Card, entries:ExpressionAttempt[], hooks:Hooks) {
  const {start,el,action,body,request,refresh} = hooks;
  start("待判或待补答的造句");
  for (const entry of entries) {
    const block = el("section","lesson-line"), detail = el("p","message");
    const written = el("p","",entry.answer);
    detail.setAttribute("role","status");
    const alive = () => block.isConnected && (body.closest("dialog") as HTMLDialogElement).open;
    const retry = () => action("再试目标表达",()=>openExpressionLesson(card,hooks,{continuation:entry}),"solid");
    block.append(el("p","small",`${dateLabel(entry.attemptedAt)} · ${entry.question.prompt}`),detail);
    if (entry.equivalent && !entry.second) {
      detail.textContent = "意思表达清楚了，可以再试本题的目标表达。";
      block.append(retry());
    } else {
      detail.before(written);
      const recheck = action("重新判分", async () => {
        detail.textContent = "正在重新判分…";
        try {
          const reply = await request("expression",{operation:"check",cardId:card.id,attemptId:entry.requestId}) as
            {state:string;result?:ExpressionResult;note?:string;equivalent?:boolean};
          if (!alive()) return;
          const result = reply.equivalent ? "意思相近" : reply.result && resultLabels[reply.result];
          detail.textContent = [result,reply.note].filter(Boolean).join(" · ") || "判分结果已保存。";
          if (reply.state === "pending") return;
          recheck.remove();
          if (reply.equivalent) {
            written.remove();
            block.append(retry());
          }
          await refresh();
        } catch (error) {
          if (alive()) detail.textContent = ipcErrorMessage(error);
        }
      },"solid");
      block.append(recheck);
    }
    body.append(block);
  }
}

function answerDraft(draft:Draft):ExpressionAnswer {
  return {question:draft.question,answer:draft.answer.trim(),firstAnswer:draft.firstAnswer.trim(),
    attemptedAt:draft.attemptedAt!,hints:draft.hints,second:draft.second};
}

export function openExpressionLesson(card:Card, hooks:Hooks,
  {planned = false, next, skip, continuation}:{planned?:boolean; next?:()=>unknown; skip?:()=>unknown; continuation?:ExpressionAttempt} = {}) {
  const {start, body, el, action, actions, label, request, refresh} = hooks;
  const key = continuation ? `${card.id}:continue:${continuation.requestId}` : card.id + (planned ? ":planned" : ":extra");
  const saved = readDrafts()[key];
  const sameTask = saved?.due === card.expression?.due && !card.expression?.attempts.some(entry=>entry.requestId === saved?.requestId);
  const matching = continuation || sameTask ? saved : undefined;
  const question = continuation?.question ?? expressionQuestion(card,matching?.question.scene) as ExpressionQuestion | undefined;
  if (!question) {
    start("表达练习");
    body.append(el("p","small","这条表达还缺少可以挖空的原句。"));
    return;
  }
  const draft:Draft = matching && JSON.stringify(question) === JSON.stringify(matching.question) ? matching : {
    requestId:crypto.randomUUID(),due:card.expression?.due,question,answer:"",firstAnswer:continuation?.firstAnswer ?? "",
    hints:[],second:!!continuation};
  if (draft.response?.version !== 2) delete draft.response;
  if (draft.response?.judge === "ai" && !draft.response.grade) {
    draft.response.grade = {verdict:draft.response.equivalent ? "equivalent" : draft.response.result, note:draft.response.text,
      judgedBy:"ai",question:draft.question,answer:draft.answer.trim()};
  }
  const rememberedDue = card.expression?.due;
  start("表达练习");
  if (planned) body.dataset.study = "true";
  const frame = el("div","lesson-body");
  body.append(frame);
  const alive = () => frame.isConnected && (body.closest("dialog") as HTMLDialogElement).open;
  let finishing = false, checking = false;
  function persist() {
    const drafts = readDrafts();
    drafts[key] = draft;
    localStorage.setItem(storeKey,JSON.stringify(drafts));
  }
  async function gradeCurrent() {
    if (checking || !alive() || draft.attemptedAt === undefined) return;
    const submitted = answerDraft(draft);
    const local = localExpressionVerdict(submitted.question,submitted.answer) as Pick<ExpressionGrade,"verdict"|"note">;
    const isCurrent = () => alive() && draft.question === submitted.question && draft.answer.trim() === submitted.answer &&
      draft.attemptedAt === submitted.attemptedAt;
    let assessed:ExpressionGrade = {...local,judgedBy:"local",question:submitted.question,answer:submitted.answer};
    if (local.verdict === "pending") {
      checking = true; draw();
      try {
        assessed = await request("judgeExpression",{cardId:card.id,continuationId:continuation?.requestId,
          question:submitted.question,answer:submitted.answer}) as ExpressionGrade;
      } catch (error) {
        assessed.note = `${ipcErrorMessage(error)} 这次作答仍待系统判分。`;
      } finally { checking = false; }
    }
    if (!isCurrent()) return;
    draft.response = {version:2,result:assessed.verdict === "equivalent" ? "wrong" : assessed.verdict,
      judge:assessed.judgedBy,text:assessed.note,...(assessed.judgedBy === "ai" ? {grade:assessed} : {}),
      ...(assessed.verdict === "equivalent" ? {equivalent:true} : {})};
    persist(); draw();
  }
  function draw() {
    const current = draft.question;
    const isScene = current.phase === "scene";
    const pending = pendingExpressionEntries(card).filter(entry => entry.requestId !== continuation?.requestId);
    const feedback = draft.response;
    const verdict = feedback?.equivalent ? "意思相近，目标表达仍需练习" : feedback && resultLabels[feedback.result];
    const status = el("p","message",checking ? "正在判分…" : [verdict,feedback?.text].filter(Boolean).join(" · "));
    status.setAttribute("role","status");
    frame.replaceChildren(el("p","label",phaseNames[current.phase]),el("p","quote",current.prompt));
    if (current.phase === "form") frame.append(el("p","small","保留这处搭配，写出原句需要的词形。"));
    const priorScene = card.expression?.attempts.findLast(entry => entry.question.phase === "scene" && independentExpression(entry))?.question.scene;
    if (isScene && !draft.attemptedAt && !continuation) {
      const scene = field(hooks);
      frame.append(label(current.scene ? "自选另一个场景" : "使用场景",scene),
        action("采用这个场景",() => {
          const changed = expressionQuestion(card,scene.value.trim()) as ExpressionQuestion | undefined;
          if (!changed?.scene && changed?.phase === "scene") { status.textContent = "请先写下这个表达用在什么场合。"; return; }
          if (!changed) return;
          draft.question = changed;
          persist(); draw();
        },"minor"));
      if (priorScene) frame.append(el("p","small","试着换一个对象或细节，再重新组织一句话。"));
    }
    const input = field(hooks,draft.answer,isScene);
    input.readOnly = !!draft.attemptedAt;
    input.oninput = () => {draft.answer = input.value; persist();};
    frame.append(label(isScene ? "写一句自己的英文" : "填写原句遮住的英文",input));
    if (draft.hints.includes("initial")) frame.append(el("p","small",`首字母 · ${current.expected.charAt(0).toUpperCase()}`));
    if (draft.hints.includes("answer") || draft.compared) frame.append(el("p","quote",current.context),el("p","small",current.translation));
    frame.append(status);

    async function finish() {
      if (finishing || !draft.response) return;
      finishing = true;
      try {
        const operation = continuation ? {operation:"continue",attemptId:continuation.requestId} :
          {operation:"finish",requestId:draft.requestId,taskDue:rememberedDue,planned};
        await request("expression",{...operation,cardId:card.id,draft:answerDraft(draft),result:draft.response.result,
          judgedBy:draft.response.judge,grade:draft.response.grade});
        const drafts = readDrafts();
        delete drafts[key];
        localStorage.setItem(storeKey,JSON.stringify(drafts));
        await refresh();
        if (!alive()) return;
        if (next) await next();
        else (body.closest("dialog") as HTMLDialogElement).close();
      } finally { finishing = false; }
    }
    if (!draft.attemptedAt) {
      frame.append(actions(action("核对", () => {
        const written = input.value.trim();
        if (!written || (isScene && !current.scene)) {status.textContent = !written ? "请先写下你的作答。" : "请先采用一个使用场景。";return;}
        draft.attemptedAt = Date.now();
        draft.answer = written;
        if (!draft.second) draft.firstAnswer = written;
        persist();
        return gradeCurrent();
      },"solid"), ...(draft.hints.length < 2 ? [action(draft.hints.length ? "查看完整表达" : "看首字母",() => {
        draft.hints.push(draft.hints.length ? "answer" : "initial"); persist(); draw();
      })] : []), ...(!continuation ? [action("不知道",() => {
        draft.attemptedAt = Date.now(); draft.answer = "";
        if (!draft.second) draft.firstAnswer = "";
        draft.compared = true;
        persist();
        return gradeCurrent();
      },"minor")] : [])));
    } else if (!checking && draft.response) {
      if (draft.response?.result === "correct" && !isScene) frame.append(el("p","small",current.expected));
      const finishLabel = continuation ? "保存补答" : (planned ? "下一题／完成" : "保存加练");
      frame.append(action(finishLabel,finish,"solid"));
      if (draft.response.result === "pending") frame.append(action("重试自动判分",gradeCurrent,"minor"));
      if (draft.response.equivalent && !draft.second) frame.append(action("再试目标表达",() => {
        draft.second = true; draft.attemptedAt = undefined; draft.answer = ""; delete draft.response;
        if (draft.compared) draft.hints = ["initial","answer"];
        persist(); draw();
      },"minor"));
      if (isScene && !draft.compared) frame.append(action("对照原句和释义",() => {draft.compared = true;persist();draw();},"minor"));
    }
    if (skip) frame.append(action("这题先放一下",skip,"minor"));
    if (pending.length) frame.append(action(`待判或待补答的造句 · ${pending.length} 条`,()=>pendingExpressions(card,pending,hooks),"minor"));
  }
  persist(); draw();
  if (draft.attemptedAt !== undefined && !draft.response) void gradeCurrent();
}

export function expressionLegacySelection(cards:Card[], hooks:Hooks) {
  const ready = cards.filter(card => !card.expression?.enabled && !card.pendingMeaning && (card.memo?.sentence ||
    card.course?.history.some(entry => entry.stage === "apply" && entry.outcome === "independent")));
  if (!ready.length) return undefined;
  return hooks.action("从写过句子的义项选择表达目标",() => {
    const {body, start, el, label, action, request, refresh} = hooks;
    start("选择想会用的表达");
    const selected = ready.map(card => {
      const check = el("input"); check.type = "checkbox";
      body.append(label(`${card.text} · ${card.translation}`,check));
      return {card,check};
    });
    body.append(action("加入表达练习",async () => {
      await request("expression",{operation:"batch-goals",cardIds:selected.filter(item=>item.check.checked).map(item=>item.card.id)});
      (body.closest("dialog") as HTMLDialogElement).close();
      await refresh();
    },"solid"));
  });
}

export function expressionComparison(hooks:Hooks) {
  const {start,el,action,label,body,request,refresh} = hooks;
  const options = hooks.cards().flatMap(card => {
    const question = comparisonQuestion(card) as ExpressionQuestion | undefined;
    return question ? [{card,question}] : [];
  });
  start("易混词对照");
  if (options.length < 2) {
    body.append(el("p","small","收录至少两条带可用原句的义项后，就能选来对照。"));
    return;
  }
  const selections = [el("select"),el("select")];
  for (const select of selections) {
    select.append(el("option","","选择一个义项"));
    select.options[0].value = "";
    for (const {card} of options) {
      const option = el("option","",`${card.text} · ${card.translation}`);
      option.value = card.id;
      select.append(option);
    }
  }
  body.append(label("第一个义项",selections[0]),label("第二个义项",selections[1]),action("开始对照",() => {
    const selected = selections.map(select => options.find(option=>option.card.id === select.value));
    if (!selected[0] || !selected[1] || selected[0] === selected[1]) throw Error("请选择两个不同的义项。");
    const picks = [selected[0],selected[1]];
    const requestId = crypto.randomUUID();
    start("对照两处原句");
    const inputs = picks.map(({question},index) => {
      const input = field(hooks);
      body.append(el("p","quote",question.prompt),el("p","small",question.translation),label(index ? "第二空" : "第一空",input));
      return input;
    });
    body.append(action("核对这一组",async () => {
      const items = picks.map(({card,question},index) => ({cardId:card.id,question,answer:inputs[index].value.trim()}));
      const reply = await request("expression",{operation:"compare",requestId,items}) as {correct:boolean};
      await refresh();
      start(reply.correct ? "这组区分正确" : "这组还需要再区分");
      for (const {question} of items) body.append(el("p","quote",question.context));
      body.append(action("再选两个义项",()=>expressionComparison(hooks),"solid"));
    },"solid"));
  },"solid"));
}

export function expressionReport(cards:Card[], comparisons:ExpressionComparison[], start:number, end:number, hooks:Hooks) {
  const {el,source} = hooks;
  const panel = el("section","notebook-section");
  const written = cards.flatMap(card=>(card.expression?.attempts ?? []).filter(entry=>entry.attemptedAt >= start &&
    entry.attemptedAt <= end).map(entry=>({card,entry}))).sort((a,b)=>b.entry.attemptedAt-a.entry.attemptedAt);
  const used = cards.flatMap(card=>(card.expression?.uses ?? []).filter(entry=>entry.at >= start && entry.at <= end)
    .map(entry=>({card,entry}))).sort((a,b)=>b.entry.at-a.entry.at);
  const practiced = el("details"), lived = el("details");
  practiced.append(el("summary","",`练习中用对 · ${new Set(written.filter(({entry}) => entry.result === "correct" && !entry.needsReview)
    .map(({card}) => card.id)).size} 个义项`));
  lived.append(el("summary","",`实际写作中用过 · ${new Set(used.map(({card}) => card.id)).size} 个义项`));
  for (const {card,entry} of written) {
    const row = el("div","lesson-line");
    row.append(el("p","",`${card.text} · ${phaseNames[entry.question.phase]}`),el("p","small",`${localDate(entry.attemptedAt)} · ${expressionStatus(entry)}`),
      el("p","small",entry.question.scene),el("p","",entry.answer || "不知道"),el("p","quote",entry.question.context));
    if (entry.second) row.append(el("p","small",`首答 ${entry.firstAnswer}`));
    if (entry.checkedAt !== undefined) row.append(el("p","small",`${localDate(entry.checkedAt)} 核对`));
    if (entry.question.url) row.append(source(entry.question.url));
    practiced.append(row);
  }
  for (const {card,entry} of used) {
    const row = el("div","lesson-line");
    row.append(el("p","",`${card.text} · ${entry.scene}`),el("p","small",`${localDate(entry.at)} · ${livedNames[entry.independence]}`));
    if (entry.sentence) row.append(el("p","quote",entry.sentence));
    lived.append(row);
  }
  panel.append(el("h2","section-heading","主动用出的表达"),practiced,lived);
  const recentComparisons = comparisons.filter(entry=>entry.at >= start && entry.at <= end).sort((a,b)=>b.at-a.at);
  if (recentComparisons.length) {
    const contrast = el("details");
    contrast.append(el("summary","",`易混词对照 · 区分正确 ${recentComparisons.filter(entry=>entry.correct).length}/${recentComparisons.length} 组`));
    for (const entry of recentComparisons) contrast.append(el("p","small",`${localDate(entry.at)} · ${entry.items.map(item=>item.question.term).join(" / ")} · ${entry.correct ? "区分正确" : "还需区分"}`));
    panel.append(contrast);
  }
  return panel;
}
