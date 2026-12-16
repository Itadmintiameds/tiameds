// Regression tests for the "unchanged compared with prior test" bug: a first-time patient's
// report was handed to the AI as its own earlier result.
//
// Run:  npm run test:ai        (Node's built-in runner; needs Node >= 22.18 / 23.6 to load .ts directly)
import test from "node:test";
import assert from "node:assert/strict";

import { buildLabReportPrompt, FIRST_TIME_RULE } from "../../src/lib/ai/labReportPrompt.ts";
import {
  selectEarlierHistory,
  stripComparisonLanguage,
  findComparisonTerm,
} from "../../src/lib/ai/aiHistoryGuard.ts";

const CBC = "1. COMPLETE BLOOD COUNT (CBC)";
const LFT = "LIVER FUNCTION TEST";

const finding = (testName, parameter, value, status = "normal", direction) => ({
  testName,
  parameter,
  value,
  unit: "u",
  normalRange: "1 - 2",
  status,
  ...(direction ? { direction } : {}),
});

const point = (testName, parameter, visitId, visitDate, value) => ({
  testName,
  parameter,
  visitId,
  visitDate,
  value,
  unit: "u",
  normalRange: "1 - 2",
});

const patient = { name: "Test Patient", age: "14 Yrs", gender: "F" };
const cbcFindings = [
  finding(CBC, "HAEMOGLOBIN", "10.8", "critical", "low"),
  finding(CBC, "M.C.V", "78", "borderline", "low"),
  finding(CBC, "PLATELET COUNT", "1.97"),
];

const promptText = (messages) => messages.map((m) => m.content).join("\n");

// Any wording that only makes sense when an earlier result exists.
const TREND_VOCABULARY =
  /unchanged|compared|previous|prior|persistent|trend|worsen|improv|stable|longstanding|long-standing|since last|again/i;

// ---------------------------------------------------------------------------------------
// (1) New patient: no comparison language, anywhere the model can see
// ---------------------------------------------------------------------------------------

test("first-time prompt: states the fact, has no trend slot, and carries the hard rule", () => {
  const messages = buildLabReportPrompt({ patient, testFindings: cbcFindings, history: [] });
  const [system, user] = messages.map((m) => m.content);

  assert.ok(system.includes(FIRST_TIME_RULE), "system prompt must carry the first-time rule");
  assert.match(user, /EARLIER RESULTS\nNone\. This is the patient's first recorded result/);
  assert.doesNotMatch(user, /EARLIER VISITS/);
  assert.doesNotMatch(user, /FIRST READING/);
  assert.match(user, /Up to 4 bullets/, "first-time clinicalInterpretation has 4 roles");
  assert.doesNotMatch(user, /Up to 5 bullets/);
});

test("first-time prompt: no comparison vocabulary anywhere except the one rule that forbids it", () => {
  const messages = buildLabReportPrompt({ patient, testFindings: cbcFindings, history: [] });
  const withoutRule = promptText(messages).replace(FIRST_TIME_RULE, "");
  assert.doesNotMatch(
    withoutRule,
    TREND_VOCABULARY,
    "a word the model never sees cannot nudge it into a false comparison"
  );
});

test("the exact failing case: a report passed as its own history is rejected, and the prompt turns first-time", () => {
  // What the app used to send for a one-visit patient: today's values as "history".
  const currentVisitId = 4501;
  const asSentBefore = cbcFindings.map((f) => point(f.testName, f.parameter, currentVisitId, "2026-12-02", f.value));
  assert.equal(asSentBefore.length, 3);

  const history = selectEarlierHistory(asSentBefore, currentVisitId);
  assert.deepEqual(history, [], "the current visit must never count as earlier");

  const messages = buildLabReportPrompt({ patient, testFindings: cbcFindings, history });
  assert.match(messages[1].content, /EARLIER RESULTS\nNone\./);
  assert.doesNotMatch(promptText(messages).replace(FIRST_TIME_RULE, ""), TREND_VOCABULARY);
});

test("guardrail: the bullet from the bug report is removed, normal bullets survive", () => {
  const insights = {
    provisionalDiagnosis: ["Microcytic hypochromic anemia, probable iron deficiency"],
    patientInterpretation: ["Your blood hemoglobin is low, which means you have anemia"],
    clinicalInterpretation: [
      "Microcytic hypochromic anemia pattern based on low Hb, MCH, and low MCV",
      "Hemoglobin decrease is mild to moderate and not acutely life-threatening",
      "Values are unchanged compared with prior test, indicating persistent abnormality",
      "Obtain serum ferritin to evaluate iron deficiency",
    ],
    tips: ["Include iron-rich foods plus vitamin C to improve iron absorption", "Avoid tea or coffee with meals"],
    doctorToVisit: "Hematologist",
  };
  const snapshot = JSON.stringify(insights);

  const { insights: cleaned, removed } = stripComparisonLanguage(insights);

  assert.equal(cleaned.clinicalInterpretation.length, 3);
  assert.ok(!cleaned.clinicalInterpretation.some((b) => /unchanged|prior|persistent/i.test(b)));
  assert.deepEqual(cleaned.provisionalDiagnosis, insights.provisionalDiagnosis);
  assert.deepEqual(cleaned.patientInterpretation, insights.patientInterpretation);
  assert.deepEqual(cleaned.tips, insights.tips, "tips are general advice and must not be touched");
  assert.equal(cleaned.doctorToVisit, "Hematologist");

  assert.equal(removed.length, 1);
  assert.equal(removed[0].field, "clinicalInterpretation");
  assert.ok(!("text" in removed[0]), "log entries must not carry patient text");
  assert.equal(JSON.stringify(insights), snapshot, "input must not be mutated");
});

test("guardrail: a field emptied by the strip becomes null; a clean report is untouched", () => {
  const onlyBad = stripComparisonLanguage({
    provisionalDiagnosis: ["Anemia, worsening compared with last visit"],
    patientInterpretation: null,
    clinicalInterpretation: ["Persistent low hemoglobin"],
    tips: ["Eat well"],
    doctorToVisit: "Hematologist",
  });
  assert.equal(onlyBad.insights.provisionalDiagnosis, null);
  assert.equal(onlyBad.insights.clinicalInterpretation, null);
  assert.equal(onlyBad.insights.patientInterpretation, null);

  const clean = {
    provisionalDiagnosis: ["Iron deficiency anemia"],
    patientInterpretation: ["Your hemoglobin is low"],
    clinicalInterpretation: ["Obtain serum ferritin"],
    tips: ["Eat iron-rich foods"],
    doctorToVisit: "Hematologist",
  };
  const result = stripComparisonLanguage(clean);
  assert.deepEqual(result.insights, clean);
  assert.deepEqual(result.removed, []);
});

test("guardrail: ordinary clinical wording is not mistaken for a comparison", () => {
  for (const bullet of [
    "Microcytic hypochromic anemia pattern based on low Hb, MCH, and low MCV",
    "Hemoglobin decrease is mild to moderate and not acutely life-threatening",
    "Obtain serum ferritin to evaluate iron deficiency",
    "Platelet count within normal limits",
    "Consider thalassemia trait if iron studies are normal",
  ]) {
    assert.equal(findComparisonTerm(bullet), null, bullet);
  }
  for (const bullet of [
    "Values are unchanged compared with prior test",
    "Persistent anemia",
    "Hemoglobin has worsened",
    "Improving trend in platelets",
    "Low hemoglobin again",
  ]) {
    assert.notEqual(findComparisonTerm(bullet), null, bullet);
  }
});

// ---------------------------------------------------------------------------------------
// (2) Patient with earlier results: the comparison is built from the EARLIER visit only
// ---------------------------------------------------------------------------------------

test("patient with an earlier CBC: history lists only that visit, with its date, and the trend slot exists", () => {
  const stored = [
    point(CBC, "HAEMOGLOBIN", 4100, "2026-10-12", "9.0"), // genuinely earlier
    point(CBC, "HAEMOGLOBIN", 4501, "2026-12-02", "10.8"), // today's own report
    point(CBC, "HAEMOGLOBIN", 4999, "2027-01-05", "11.5"), // a LATER visit (report reopened after newer visits exist)
  ];
  const history = selectEarlierHistory(stored, 4501);
  assert.equal(history.length, 1);
  assert.equal(history[0].visitId, 4100);

  const messages = buildLabReportPrompt({ patient, testFindings: cbcFindings, history });
  const [system, user] = messages.map((m) => m.content);

  assert.match(user, /EARLIER VISITS \(all before today's report/);
  assert.match(user, /2026-10-12: 9\.0 u/);
  assert.doesNotMatch(user, /2026-12-02: 10\.8/, "today's value must not appear as an earlier result");
  assert.doesNotMatch(user, /2027-01-05/, "a later visit must not appear");
  assert.doesNotMatch(user, /EARLIER RESULTS\nNone/);
  assert.match(user, /Up to 5 bullets/);
  assert.match(system, /naming the earlier date/);
  assert.ok(!system.includes(FIRST_TIME_RULE));
});

test("patient with an earlier LFT but never a CBC: the CBC is named as a first reading", () => {
  const findings = [...cbcFindings, finding(LFT, "SGPT", "40")];
  const history = [point(LFT, "SGPT", 4100, "2026-10-12", "35")];

  const user = buildLabReportPrompt({ patient, testFindings: findings, history })[1].content;

  assert.match(user, /EARLIER VISITS/);
  assert.match(user, new RegExp(`FIRST READING \\(no earlier results - do not compare\\): ${CBC.replace(/[()]/g, "\\$&").replace(".", "\\.")}`));
  assert.doesNotMatch(user, /FIRST READING[^\n]*LIVER FUNCTION TEST/, "the LFT does have history");
});

test("every test has earlier results: no FIRST READING line", () => {
  const history = [point(CBC, "HAEMOGLOBIN", 4100, "2026-10-12", "9.0")];
  const user = buildLabReportPrompt({ patient, testFindings: cbcFindings, history })[1].content;
  assert.doesNotMatch(user, /FIRST READING/);
});

// ---------------------------------------------------------------------------------------
// (3) Isolation: only strictly-earlier, provable visits get through
// ---------------------------------------------------------------------------------------

test("selectEarlierHistory keeps only points provably before the current visit", () => {
  const history = [
    point(CBC, "HB", 10, "d1", "1"),
    point(CBC, "HB", 20, "d2", "2"),
    point(CBC, "HB", 30, "d3", "3"), // equal to current -> out
    point(CBC, "HB", 40, "d4", "4"), // later -> out
    { testName: CBC, parameter: "HB", visitDate: "d0", value: "0" }, // no visitId -> cannot prove earlier
    { testName: CBC, parameter: "HB", visitId: null, visitDate: "d0", value: "0" },
    { testName: CBC, parameter: "HB", visitId: "10", visitDate: "d0", value: "0" }, // wrong type
    null,
    "garbage",
  ];
  assert.deepEqual(
    selectEarlierHistory(history, 30).map((p) => p.visitId),
    [10, 20]
  );
});

test("selectEarlierHistory fails safe: unknown current visit or malformed input yields no history", () => {
  const history = [point(CBC, "HB", 10, "d1", "1")];
  assert.deepEqual(selectEarlierHistory(history, undefined), []);
  assert.deepEqual(selectEarlierHistory(history, null), []);
  assert.deepEqual(selectEarlierHistory(history, "30"), []);
  assert.deepEqual(selectEarlierHistory(history, Number.NaN), []);
  assert.deepEqual(selectEarlierHistory(undefined, 30), []);
  assert.deepEqual(selectEarlierHistory({ not: "an array" }, 30), []);
});
