// Natural class ordering is applied to the complete authorized snapshot before
// filtering, pagination and exports. A 2–3 cohort follows grade 2, before grade 3.
const natural=new Intl.Collator('uz',{numeric:true,sensitivity:'base'});
type ClassLabel={id:string;code:string;grade:number};
export function sortedGroupClasses<T extends ClassLabel>(classes:T[]):T[]{
 return [...new Map(classes.map(c=>[c.id,c])).values()].sort((a,b)=>a.grade-b.grade||natural.compare(a.code,b.code)||a.id.localeCompare(b.id));
}
export function compareDirectoryGroups(a:{id:string;classes:ClassLabel[];subject:{name:string};name:string;code:string},b:typeof a){
 const bounds=(v:typeof a)=>v.classes.length?[Math.min(...v.classes.map(c=>c.grade)),Math.max(...v.classes.map(c=>c.grade))]:[99,99];
 const ar=bounds(a),br=bounds(b);
 return ar[0]-br[0]||ar[1]-br[1]||natural.compare(a.classes.map(c=>c.code).join(', '),b.classes.map(c=>c.code).join(', '))||natural.compare(a.subject.name,b.subject.name)||natural.compare(a.name,b.name)||natural.compare(a.code,b.code)||a.id.localeCompare(b.id);
}
