import {describe,it,expect} from 'vitest';
import {chooseLeaders,rankingAverage,RankingCandidate} from '../apps/api/src/director-ranking-rules';
const pupil=(id:string,extra:Partial<RankingCandidate>={}):RankingCandidate=>({studentNo:id,name:'Synthetic '+id,classCode:'8A',grade:8,score:90,count:5,attendance:90,penalty:0,...extra});
describe('dashboard ranking rules',()=>{
 it('takes five from each complete parallel before limiting the school to twenty, without mutating input',()=>{
  const rows=Array.from({length:55},(_,i)=>pupil(String(i).padStart(3,'0'),{grade:Math.floor(i/11)+5,score:100-i/10})),original=JSON.stringify(rows),result=chooseLeaders(rows);
  expect(result).toHaveLength(20);expect(result[0].studentNo).toBe('000');expect(result[5].studentNo).toBe('011');expect(result.map(x=>x.rank)).toEqual(Array.from({length:20},(_,i)=>i+1));expect(Math.max(...[5,6,7,8,9].map(g=>result.filter(p=>p.grade===g).length))).toBe(5);expect(JSON.stringify(rows)).toBe(original);
 });
 it('requires five effective grades and breaks equal scores by known attendance, fewer penalties and stable pupil number',()=>{
  const result=chooseLeaders([pupil('few',{count:4,score:100}),pupil('invalid',{score:NaN}),pupil('absent',{attendance:0}),pupil('unknown',{attendance:null}),pupil('more-penalty',{penalty:5}),pupil('002'),pupil('001'),pupil('higher',{score:91})]);
  expect(result.map(p=>p.studentNo)).toEqual(['higher','001','002','more-penalty','absent']);
 });
 it('rounds equally weighted subject averages exactly at half-tenth boundaries',()=>{expect(rankingAverage([50.3,50.4])).toBe(50.4);expect(rankingAverage([50.3,78.6])).toBe(64.5);expect(rankingAverage([80,80,100])).toBe(86.7);expect(rankingAverage([])).toBeNull()});
 it('ranks all five thousand eligible pupils rather than an arbitrary first page',()=>{
  const rows=Array.from({length:5000},(_,i)=>pupil(String(i),{score:i/50,grade:i%11+1}));expect(chooseLeaders(rows)[0].studentNo).toBe('4999');
 });
});
