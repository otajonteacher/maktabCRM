export type RankingCandidate={studentNo:string;name:string;classCode:string;grade:number;score:number;count:number;attendance:number|null;penalty:number};
/** Deterministic ordering: rank the complete parallel cohort before the school top 20. */
export function chooseLeaders(candidates:RankingCandidate[]){
 const compare=(a:RankingCandidate,b:RankingCandidate)=>b.score-a.score||(b.attendance??-1)-(a.attendance??-1)||a.penalty-b.penalty||a.studentNo.localeCompare(b.studentNo);
 const counts=new Map<number,number>();
 return [...candidates].filter(x=>x.count>=5&&Number.isFinite(x.score)).sort(compare).filter(x=>{const n=counts.get(x.grade)||0;counts.set(x.grade,n+1);return n<5}).slice(0,20).map((x,i)=>({...x,rank:i+1}));
}

/** Subject averages already have one decimal: sum integer tenths before rounding their mean. */
export function rankingAverage(scores:number[]){
 if(!scores.length)return null;
 const tenths=scores.reduce((n,score)=>n+Math.round(score*10),0);
 return Math.floor((2*tenths+scores.length)/(2*scores.length))/10;
}
