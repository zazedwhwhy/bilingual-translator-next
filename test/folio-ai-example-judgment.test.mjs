import assert from "node:assert/strict";
import test from "node:test";
import { dailyCoach } from "../desk/app/daily-coach.ts";

test("AI example judgment requires an issued sentence and respects disabled AI grading", async () => {
  const term = "waive";
  const translation = "免收";
  const sentence = "We waive the fee for children.";
  const state = { records:[{id:"sense",text:term,context:"They waive tuition.",url:"https://example.test/",translation}],
    preferences:{level:"B1",meaningAI:false} };
  let calls = 0;
  const fetcher = async (_url,request) => {
    const material = JSON.parse(JSON.parse(request.body).messages[1].content);
    let result = {sentence};
    if (++calls > 1) {
      assert.deepEqual(material,{term,source:sentence,meaning:translation,answer:"不用交费"});
      result = {verdict:"correct",reason:"这里指免除费用。"};
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(result)}}]});
  };
  const connection = {provider:"openai",model:"mock",secret:"mock"};
  const coach = dailyCoach("",async () => state,() => connection,fetcher);
  const sample = await coach.newExample("sense");
  assert.equal(sample.sentence,sentence);
  const input = {id:"sense",exampleId:sample.id,answer:"不用交费"};
  await assert.rejects(() => coach.judgeExample(input),/关闭/);
  assert.equal(calls,1);
  state.preferences.meaningAI = true;
  await assert.rejects(() => coach.judgeExample({...input,exampleId:"other"}),/重开|重新/);
  const judged = await coach.judgeExample(input);
  assert.deepEqual(judged,{verdict:"correct",reason:"这里指免除费用。",method:"ai"});
  state.records[0].translation = "指控";
  await assert.rejects(() => coach.judgeExample(input),/已变/);
  assert.equal(calls,2);
});
