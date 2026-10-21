export type SchoolBrand={name:string;shortName:string;slogan:string;color:string;version:number;menuTheme:'DARK'|'LIGHT';brandingConfigured:boolean;hasSquare:boolean;hasWide:boolean};
export function luminance(hex:string){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0)}
export function brandPalette(color:string,theme:string){
 const valid=/^#[0-9a-f]{6}$/i.test(color)?color:'#14213d',l=luminance(valid),navy=luminance('#14213d'),ink=(l+.05)/(navy+.05)>=4.5?'#14213d':1.05/(l+.05)>=4.5?'#ffffff':'#000000',il=luminance(ink),contrast=(Math.max(l,il)+.05)/(Math.min(l,il)+.05);
 const rgb=[1,3,5].map(i=>parseInt(valid.slice(i,i+2),16));
 const menu=theme==='LIGHT'?'#ffffff':'#'+rgb.map(v=>Math.round(v*.25+10).toString(16).padStart(2,'0')).join('');
 return {color:valid,ink,menu,menuInk:theme==='LIGHT'?'#14213d':'#ffffff',muted:theme==='LIGHT'?'#60718f':'#b9c7de',contrast:contrast.toFixed(1)};
}
export function monogram(name:string){return name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()||'M'}
export function brandLogo(s:SchoolBrand,kind='square'){return '/api/branding/logo?'+new URLSearchParams({kind,v:String(s.version)})}
