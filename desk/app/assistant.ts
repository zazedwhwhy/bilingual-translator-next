import type { Connection, Query } from "./api.ts";
import { buildRequest, decodeResponse } from "../../src/providers/registry.js";
import { learningRequest, learningResponse } from "../../src/learning/ai.js";
import { requestJson } from "../../src/background/transport.js";
import { Failure, publicError } from "../../src/shared/core.js";

export function validateConnection(c: Connection): Connection {
  if (
    !c ||
    !["deepseek", "openai"].includes(c.provider) ||
    typeof c.model !== "string" ||
    !c.model.trim() ||
    c.model.length > 160 ||
    typeof c.secret !== "string" ||
    !c.secret.trim() ||
    c.secret.length > 1024 ||
    /[\r\n]/.test(c.secret)
  )
    throw Error("请填写服务、模型名称和有效的 API Key。");
  return {
    provider: c.provider,
    model: c.model.trim(),
    secret: c.secret.trim(),
  };
}

export function validateTranslationKey(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 1024 || /[\r\n]/.test(value))
    throw Error("请填写有效的 Google Cloud 翻译 API Key。");
  return value.trim();
}

export async function translateMeaning(text: unknown, key: string | null, fetcher = fetch, signal?: AbortSignal) {
  if (!key) throw Error("请先在「设置 → 配置翻译 API」填写 Google Cloud 翻译 API Key。");
  if (typeof text !== "string" || !text.trim() || text.length > 600)
    throw Error("请选择不超过 600 字符的有效表达。");
  const config = {provider:"google",secret:key,source:"en",target:"zh-CN"};
  const items = [{id:"meaning",text:text.trim()}];
  try {
    const transport = {fetcher, signal};
    const data = await requestJson(buildRequest(items,config),transport);
    const candidate = (decodeResponse(data,items,config.provider)[0].text as string).trim();
    if (!candidate || candidate.length > 12000 || candidate.toLowerCase() === items[0].text.toLowerCase())
      throw Error("翻译 API 没有返回可用的中文释义，可手填或使用 AI 补释义。");
    return candidate;
  } catch (error) {
    throw displayFailure(error);
  }
}

function displayFailure(error: unknown) {
  if (!(error instanceof Failure) && !(error instanceof Error && "code" in error && error.code === "LEARNING_RESPONSE"))
    return error;
  const detail = publicError(error);
  return Error(detail.code + " · " + detail.message + (detail.status ? " (HTTP " + detail.status + ")" : ""), {cause:error});
}

export async function assist(
  query: Query,
  connection: Connection | null,
  fetcher = fetch,
  signal?: AbortSignal,
) {
  if (!connection) throw Error("请先在「AI 连接」填写服务和密钥。");
  const { kind, text, context } = query;
  if (
    !["expression", "paragraph", "captureMeaning", "captureExample"].includes(kind) ||
    typeof text !== "string" ||
    !text.trim() ||
    text.length > (kind === "paragraph" ? 6000 : 600) ||
    typeof context !== "string" ||
    context.length > 2000 ||
    (kind !== "paragraph" && !context.includes(text))
  )
    throw Error("选区无效或过长，请缩小到一个表达或段落。");
  const config = { ...connection, source: "en", target: "zh-CN" };
  const items = [{ id: "p1", text }];
  const transport = {fetcher, signal};
  try {
    if (kind === "paragraph") {
      const data = await requestJson(buildRequest(items, config), transport);
      return decodeResponse(data, items, config.provider)[0].text as string;
    }
    const spec = learningRequest(
      "explain",
      context,
      { level: "B1", preference: "practical" },
      config,
    );
    const body = JSON.parse(spec.body);
    body.messages[0].content += kind === "captureExample"
      ? " Put exactly one natural English sentence containing the selected wording verbatim in the explanation field. No labels, notes or translation."
      : kind === "captureMeaning"
        ? " Put only the concise Chinese gloss for the selected wording in this exact source in the explanation field. Use at most 26 Chinese characters. No POS label, usage note or alternatives."
        : " Put one short Chinese meaning for this specific use first. Add one usage note only when helpful.";
    if (query.surface === "interface")
      body.messages[0].content +=
        " This is a website control or notice. Explain what its wording implies. The exact effect may depend on the site. Do not claim anything was clicked.";
    body.messages[body.messages.length - 1].content = JSON.stringify({
      selected: text,
      source: context,
    });
    spec.body = JSON.stringify(body);
    const data = await requestJson(spec, transport);
    const result = learningResponse("explain", data, config.provider, context);
    return result.explanation as string;
  } catch (error) {
    throw displayFailure(error);
  }
}
