import assert from "node:assert/strict";
import {test} from "node:test";
import {buildMeaningChoices} from "../desk/app/distractors.ts";

const row = {id:"port",text:"harbor",translation:"港口",acceptedMeanings:[{text:"庇护所"}]};
const offline = ["n. 港口", "n. 山谷", "n. 庇护所入口", "adj. 寒冷的", "n. 泥土", "v. 泥土"];

test("a one-word library receives four distinct offline choices with no equivalent meaning", () => {
  assert.deepEqual(new Set(buildMeaningChoices(row,"港口",[row],offline,() => 0)),
    new Set(["港口","山谷","寒冷的","泥土"]));
});

test("clean glosses from the library are used without POS labels; offline meanings fill only remaining slots", () => {
  const library = [row,{id:"eyes",text:"watch",translation:"仔细观察"},{id:"half",text:"bay",translation:"港"},
    {id:"cat",text:"cat",translation:"n. 猫；猫科动物"}];
  assert.deepEqual(new Set(buildMeaningChoices(row,"n. 港口",library,offline,() => 0)),
    new Set(["港口","仔细观察","猫","山谷"]));
});

test("a standalone word does not show its other meanings as false options", () => {
  const bank = {...row,id:"bank.money",text:"bank",context:"bank",translation:"银行",acceptedMeanings:[]};
  const bankOfRiver = {...bank,id:"bank.river",translation:"河岸"};
  const entries = ["n. 河岸","n. 堤坝","n. 灯笼","adj. 寒冷","n. 花瓣"];
  assert.deepEqual(new Set(buildMeaningChoices(bank,"银行",[bank,bankOfRiver],entries,() => 0,"n. 银行, 河岸, 堤坝")),
    new Set(["银行","灯笼","寒冷","花瓣"]));
});
