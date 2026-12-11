export type Kind = "词汇" | "表达" | "句式";
export interface PageTranslation { provider: "next" | "fluentread"; value: string }
export type Stage = "recall" | "rebuild" | "apply" | "maintain";
export type Outcome = "independent" | "hint" | "forgot";
export type ReplayMode = "read" | "listen" | "spell";
export type SourceReview = {context:string; url:string; mode:ReplayMode; at:number; due:number};
export type MeaningMode = "choice" | "flashcard" | "fill";
export type MeaningResult = "correct" | "wrong" | "unknown";
export type MeaningJudge = "local" | "ai" | "manual";
export type MeaningChange = "ai-add" | "manual-add" | "suppress";
export type MeaningFeedback = {verdict: "correct" | "wrong" | "unsure"; reusable: boolean; reason: string};
export type PracticeFeedback = {verdict: MeaningFeedback["verdict"]; method?: "local" | "ai"; reason?: string};
export type WrittenMeaningFeedback = PracticeFeedback & {reusable?:boolean} & (
  {method:"local" | "ai"} | {verdict:"unsure"}
);
export type AcceptedMeaning = {text:string; addedBy:"ai"|"manual"; at:number; revokedAt?:number};
export type MeaningSource = {context:string; url:string; translation:string};
export type MeaningHistory = MeaningSource & {mode:MeaningMode; result:MeaningResult; judgedBy:MeaningJudge; answer:string; assisted:boolean; guessed?:boolean; answeredAt?:number; previousExposureAt?:number; invalidatedAt?:number};
export type StudyAttempt = {at:number; stage:Stage; outcome:Outcome; wordCheck?:"spelled"|"deferred";
  sourceAccess?:"opened"|"saved"; meaning?:MeaningHistory;
  correction?:{at:number; result:"corrected"|"deferred"; meaning?:MeaningHistory}};
export type ExpressionPhase = "cloze" | "form" | "scene";
export type ExpressionResult = "correct" | "wrong" | "form" | "pending";
export type ExpressionHint = "initial" | "answer";
export type ExpressionIndependence = "independent" | "looked-up" | "unspecified";
export type ExpressionQuestion = {phase:ExpressionPhase; scene:string; prompt:string; expected:string;
  term:string; context:string; url:string; translation:string};
export type ExpressionAnswer = {question:ExpressionQuestion; answer:string; firstAnswer:string; attemptedAt:number;
  hints:ExpressionHint[]; second:boolean};
export type ExpressionAttempt = ExpressionAnswer & {requestId:string; result:ExpressionResult; judgedBy:MeaningJudge;
  planned:boolean; confirmedAt:number; checkedAt?:number; needsReview?:true; equivalent?:true; continuedAt?:number};
export type ExpressionUse = {requestId:string; at:number; scene:string; sentence:string; independence:ExpressionIndependence};
export type ExpressionComparison = {requestId:string; at:number; correct:boolean;
  items:{cardId:string;question:ExpressionQuestion;answer:string}[]};
export interface Card {
  reading?: {interval:number;remedial:boolean;last14At?:number};
  reencounters?: {id:string;at:number;context:string;url:string;assessment:"independent"|"with-translation";crossArticle:boolean;invalidatedAt?:number;
    credit?: {date:string;at:number;question: {context:string;url:string;due:number};revokedAt?:number}}[];
  meaningExposures?: {at:number;question:string}[];
  expression?: {enabled:boolean; scene:string; due:number; phase:ExpressionPhase;
    attempts:ExpressionAttempt[]; uses:ExpressionUse[]};
  expressionTask?: true;
  pendingMeaning?: true;
  waitingForSource?: true;
  pastSources?: { text:string; context:string; url:string; title:string; translation:string }[];
  sourceReviews?: SourceReview[];
  sourceSupplement?: SourceReview;
  acceptedMeanings?: AcceptedMeaning[];
  meaningIssues?: {context:string; url:string; at:number; translation?:string; resolvedAt?:number}[];
  replays?: {mode:ReplayMode;result:"solo"|"help";at:number;context:string;url:string;planned?:true}[];
  course?: {stage:Stage; history:StudyAttempt[]};
  created: number;
  memo?: Partial<Record<"sentence" | "parts" | "scene" | "sketch" | "reply" | "replyGoal", string>>;
  pageTranslation?: PageTranslation;
  kind?: Kind;
  articleTitle?: string;
  articleId?: string;
  encounters?: {
    text: string;
    context: string;
    translation: string;
    url: string;
    title: string;
    independent: boolean;
    at?: number;
    pageTranslation?: PageTranslation;
  }[];
  id: string;
  text: string;
  translation: string;
  context: string;
  url: string;
  step: number;
  due: number;
  remembered: number;
  forgotten: number;
  learning: boolean;
}
export function termPattern(terms: string[]) {
  const escaped = [...new Set(terms.filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!escaped.length) return null;
  return new RegExp(
    "(?<![\\p{L}\\p{N}_])(?:" + escaped.join("|") + ")(?![\\p{L}\\p{N}_])",
    "giu",
  );
}
export function ranges(
  text: string,
  re: RegExp | null,
): { start: number; end: number; term: string }[] {
  if (!re) return [];
  return [...text.matchAll(re)].map((m) => ({
    start: m.index!,
    end: m.index! + m[0].length,
    term: m[0],
  }));
}
export function cloze(card: Pick<Card, "text" | "context">) {
  const matches = ranges(card.context, termPattern([card.text]));
  if (!matches.length) return "";
  let result = "",
    end = 0;
  for (const span of matches) {
    result += card.context.slice(end, span.start) + "______";
    end = span.end;
  }
  return result + card.context.slice(end);
}
