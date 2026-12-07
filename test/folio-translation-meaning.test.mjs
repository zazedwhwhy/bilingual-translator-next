import { test } from "node:test";
import assert from "node:assert/strict";
import * as assistant from "../desk/app/assistant.ts";

test("a requested translation candidate sends only the expression to the configured Google endpoint", async () => {
  const fakeKey = "fixture-only";
  const candidate = await assistant.translateMeaning("  have a consequence  ", fakeKey, async (address, request) => {
    const url = new URL(address);
    assert.equal(url.origin + url.pathname,"https://translation.googleapis.com/language/translate/v2");
    assert.equal(url.searchParams.get("key"),fakeKey);
    assert.deepEqual(JSON.parse(request.body),{q:["have a consequence"],source:"en",target:"zh-CN",format:"text"});
    return Response.json({data:{translations:[{translatedText:"产生影响"}]}});
  });
  assert.equal(candidate,"产生影响");
});

test("translation candidate returns actionable errors for missing credentials and provider failure", async () => {
  const unexpected = () => { throw Error("unexpected network call"); };
  await assert.rejects(assistant.translateMeaning("charge",null,unexpected),/翻译 API/);
  await assert.rejects(assistant.translateMeaning(" ","fixture-only",unexpected),/表达/);
  await assert.rejects(assistant.translateMeaning("charge","fixture-only",async () =>
    Response.json({error:{message:"fixture secret or response"}},{status:403})),
    error => /403/.test(error.message) && !/fixture/.test(error.message));
});
