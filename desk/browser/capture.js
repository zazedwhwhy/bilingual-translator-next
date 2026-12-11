const receipts = new Map([
  ["created", "已收录到「表达库」，可进入次日的日课。"],
  ["duplicate", "这条原句已在「表达库」。"],
  ["encounter", "已在「表达库」记下这次重遇。"],
  ["pending", "已暂存，待补释义。"],
]);

export function captureReceipt(result) {
  const receipt = receipts.get(result?.state);
  if (receipt && typeof result.id === "string" && result.id.trim()) {
    if (result.autoMerged) return `已并入已有义项（${result.mergedTranslation}）`;
    if (result.savedForLater && result.state === "created") return "已先收藏，可在表达库主动加入日课。";
    if (result.savedForLater && result.state === "encounter") return result.due > 0
      ? `已收藏新出处。原到期日 ${new Date(result.due).toLocaleDateString("zh-CN")}。`
      : "已收藏新出处。";
    return receipt;
  }
  if (result?.state === "choose" && Array.isArray(result.senses) && result.senses.length)
    return null;
  throw Error("桌面未返回有效的收录结果，请重试。");
}

export function captureMeaning(meaning, independent = false) {
  const translation = independent ? "" : meaning?.trim() || "";
  return translation || independent ? {translation} : {translation, deferMeaning:true};
}

export function highlightTerm(node, context, term) {
  const start = term ? context.indexOf(term) : -1;
  if (start < 0) { node.textContent = context; return; }
  const mark = document.createElement("mark");
  mark.textContent = term;
  node.replaceChildren(document.createTextNode(context.slice(0,start)),mark,
    document.createTextNode(context.slice(start + term.length)));
}

export function meaningTools(area, hit, button, choose) {
  area.replaceChildren();
  if (!hit) return;
  if (hit.senses?.length > 1) {
    const chips = document.createElement("div");
    chips.className = "sense-chips";
    for (const sense of hit.senses.slice(0,6)) {
      const chip = button(sense,() => {
        choose(sense);
        for (const item of chips.children) item.setAttribute("aria-pressed",String(item === chip));
      },"ink-tool");
      chip.setAttribute("aria-pressed","false");
      chips.append(chip);
    }
    area.append(chips);
  }
  if (hit.fullMeaning) {
    const full = document.createElement("details"), label = document.createElement("summary"), text = document.createElement("p");
    full.className = "dictionary-full";
    label.textContent = "完整词典";
    text.textContent = hit.fullMeaning;
    full.append(label,text);
    area.append(full);
  }
}

export function readAloud(text) {
  if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) throw Error("这个浏览器没有提供语音。");
  const voice = speechSynthesis.getVoices().find(voice => voice.localService && /^en(?:-|$)/i.test(voice.lang));
  if (!voice) throw Error("未找到本机英语语音。");
  const speech = new SpeechSynthesisUtterance(text);
  speech.voice = voice;
  speech.lang = voice.lang;
  speechSynthesis.cancel();
  speechSynthesis.speak(speech);
}

const encounterId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2,"0")).join("");

export function captureActions({ area, button, send, message, onSaved, onMissingMeaning, onFailure, onEdit }) {
  let revision = 0;
  let busy = false;

  function reset() {
    revision++;
    busy = false;
    area.replaceChildren();
  }

  function showFailure(error, retry) {
    message(`尚未确认收录。${error.message}`);
    area.replaceChildren(button("重试", retry));
  }

  function showResult(result, payload) {
    const receipt = captureReceipt(result);
    if (receipt) {
      const actions = onEdit ? [button(result.state === "pending" ? "补释义或场景" : "修改释义或补场景", () => onEdit(result,payload))] : [];
      if (result.autoMerged) actions.unshift(button("拆成新义项",async () => {
        const split = await send("capture-split",{...payload,id:result.id,attachedAt:result.attachedAt,
          translation:payload.automaticMeaning || payload.translation === result.mergedTranslation ? "" : payload.translation});
        if (!split?.targetId) throw Error("桌面未确认义项已拆分。");
        area.replaceChildren();
        message("已拆出新义项，可在表达库核对释义。");
      },"ink-tool"));
      area.replaceChildren(...actions);
      message(receipt);
      onSaved?.();
      return;
    }
    message("请选择这次原句所属的义项。");
    const options = result.senses.map(({ id, text, translation, context, canReencounter }) => {
      const choice = document.createElement("div");
      const example = document.createElement("p");
      example.textContent = `${translation} · ${context}`;
      const name = text && text.toLowerCase() !== payload.text.toLowerCase() ? `收录到 ${text} · ${translation}` : "补到这个义项";
      choice.append(example, button(name, () => save({ ...payload, senseId: id, deferMeaning:false, lookupMissing:false })));
      if (canReencounter) choice.append(...assessmentButtons(id,payload));
      return choice;
    });
    area.replaceChildren(...options, button("作为新义项收录", () => {
      if (payload.independent && !payload.reading && !payload.translation) {
        onMissingMeaning();
        return;
      }
      return save({
        ...payload,
        senseId: "new",
        ...(payload.independent ? { independent: false, translation: payload.reading || payload.translation } : {}),
      });
    }));
  }

  function assessmentButtons(senseId, payload) {
    return [
      ["看译文前就懂了", "independent"],
      ["看译文后才懂", "with-translation"],
    ].map(([name,assessment]) => button(name, () => writeEncounter("reencounter", {
      ...payload, id:encounterId(), senseId, assessment,
    })));
  }

  function showEncounters(senses, payload) {
    if (!senses?.length) {
      message("表达库还没有匹配的义项，可以先收录。");
      return;
    }
    message("选择本句所属的义项和实际理解方式。");
    area.replaceChildren(...senses.map(({id,text,translation,context}) => {
      const choice = document.createElement("div");
      const example = document.createElement("p");
      example.textContent = `${text} · ${translation} · ${context}`;
      choice.append(example,...assessmentButtons(id,payload));
      return choice;
    }));
  }

  async function writeEncounter(route, input) {
    if (busy) return;
    busy = true;
    const active = revision;
    message("正在更新这次重遇…");
    try {
      const result = await send(route,input);
      if (active !== revision) return;
      const {encounter, state, canCredit} = result || {};
      if (encounter?.id !== input.id || result.id !== input.senseId || !["recorded","credited"].includes(state))
        throw Error("桌面未确认这次重遇，请重试。");
      const reference = {id:encounter.id,senseId:result.id};
      const buttons = [];
      if (canCredit) buttons.push(button("抵今天的认义", () => writeEncounter("reencounter-credit",reference)));
      if (state === "credited") buttons.push(button("撤销抵扣", () => writeEncounter("reencounter-amend",reference)));
      if (encounter.assessment === "independent") buttons.push(button("改为看译文后才懂", () => writeEncounter("reencounter-amend",{
        ...reference,assessment:"with-translation",
      })));
      area.replaceChildren(...buttons);
      message(state === "credited" ? "已记下独立读懂，并完成今天这道认义题。"
        : encounter.assessment === "with-translation" ? "已记下这次借助译文读懂。"
        : route === "reencounter-credit" ? "已保留重遇。这道认义题已完成或今日安排已更新。"
        : route === "reencounter-amend" ? "已撤销抵扣，保留这次独立读懂。" : "已记下这次独立读懂。");
      onSaved?.();
    } catch (error) {
      if (active === revision) {
        message(`尚未确认这次操作。${error.message}`);
        area.replaceChildren(button("重试", () => writeEncounter(route,input)));
        if (route === "reencounter") await onFailure?.(error,input,route);
      }
    } finally {
      if (active === revision) busy = false;
    }
  }

  async function save(payload) {
    if (busy) return;
    if (!payload.requestId) payload = {...payload,requestId:encounterId()};
    busy = true;
    const active = revision;
    message("正在保存到桌面学习库…");
    try {
      const result = await send("save", payload);
      if (active === revision) showResult(result, payload);
    } catch (error) {
      if (active === revision) {
        showFailure(error, () => save(payload));
        await onFailure?.(error, payload);
      }
    } finally {
      if (active === revision) busy = false;
    }
  }

  return { reset, save, showFailure, showResult, showEncounters };
}
