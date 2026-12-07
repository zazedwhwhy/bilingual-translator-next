// Short authored usage notes. Ambiguous expressions need specific evidence in the sentence.
const phrases: Record<string, string> = {
  "opt in": "主动选择加入或启用某项服务。",
  "opt out": "选择退出或关闭原先提供的服务。",
  "read-only": "只读，可以查看内容，但不能在这里修改。",
  "sign in": "登录已有账户。",
  "sign up": "注册新账户。",
  dismiss: "关闭或收起这条提示。具体影响以网站说明为准。",
  "learn more": "查看更详细的说明。",
  "roll back": "回退到先前的状态或版本。",
  "step by step": "一步一步地，按顺序进行。",
  "by default": "默认情况下，尚未自行修改设置时。",
  "out of the box": "开箱即可用，通常指无需额外配置。",
  "heads up": "提醒一下，后面通常是对方可能想提前知道的事。",
  "take it with a grain of salt": "有所保留地看待，别全盘相信。",
  "as far as i know": "据我所知。说话的人给自己的判断保留了余地。",
  "on the other hand": "另一方面，引出不同的考虑。",
  "on a whim": "一时兴起，临时做了这个决定。",
};
export function localUsage(text: string, context: string) {
  const term = text.toLowerCase().trim();
  if (/^(?:fall|falls|fell|fallen|falling) through$/.test(term)) {
    const line = context.toLowerCase();
    if (
      /\b(?:fall|falls|fell|fallen|falling) through (?:the |an? )?(?:thin )?(?:ice|floor|roof|window|trapdoor|net|gap|hole)\b/.test(
        line,
      )
    )
      return {
        sense: "fall:physical",
        meaning: "从冰面、地板或开口处掉了下去。这里描述实际发生的动作。",
      };
    if (
      /\b(?:plan|plans|proposal|deal|agreement|purchase|sale|funding|negotiations)\b/.test(
        line,
      )
    )
      return {
        sense: "fall:plan",
        meaning: "原先计划或商谈的事情没能实现，落空了。",
      };
    return null;
  }
  return Object.hasOwn(phrases, term)
    ? { sense: term, meaning: phrases[term] }
    : null;
}
type Context = { text: string; context: string; translation: string };
export function priorMeaning(
  row: (Context & { encounters?: Context[] }) | undefined,
  clip: { text: string; context: string },
) {
  if (!row) return null;
  const candidates = [row, ...(row.encounters || [])];
  const same = candidates.find((c) => c.context === clip.context);
  if (same) return same.translation;
  const sense = localUsage(clip.text, clip.context)?.sense;
  if (!sense) return null;
  return (
    candidates.find((c) => localUsage(c.text, c.context)?.sense === sense)
      ?.translation || null
  );
}
