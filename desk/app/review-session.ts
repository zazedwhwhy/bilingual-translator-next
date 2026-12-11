export type ReviewAnswer = "correct" | "fuzzy" | "miss";
type ReviewItem = {id:string; repeats:number; deferred:boolean};
export type ReviewSession = {
  queue: ReviewItem[];
  results: Map<string,{first:ReviewAnswer;latest:ReviewAnswer}>;
  warmup: boolean;
};

export function startReviewSession(ids: readonly string[], warmup = false): ReviewSession {
  return {queue:[...new Set(ids)].map(id => ({id,repeats:0,deferred:false})),results:new Map(),warmup};
}

export function advanceReview(session: ReviewSession, answer: ReviewAnswer | "skip" | "mastered" | "completed"): ReviewSession {
  const [current,...queue] = session.queue;
  if (!current) return session;
  const results = new Map(session.results);
  if (answer === "correct" || answer === "fuzzy" || answer === "miss") {
    results.set(current.id,{first:results.get(current.id)?.first ?? answer,latest:answer});
  }
  if (answer === "miss" && current.repeats < 2) {
    queue.splice(2,0,{...current,repeats:current.repeats+1});
  } else if (answer === "skip" && !current.deferred) {
    queue.splice(2,0,{...current,deferred:true});
  }
  return {...session,queue,results};
}
