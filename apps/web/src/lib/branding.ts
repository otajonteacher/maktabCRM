export type SchoolBrand={name:string;shortName:string;slogan:string;color:string;version:number;menuTheme:'DARK'|'LIGHT';menuBackground:string;menuActiveColor:string;buttonColor:string;logoBackground:string;brandingConfigured:boolean;hasSquare:boolean;hasWide:boolean};
export function luminance(hex:string){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0)}
function validColor(color:string|undefined,fallback:string){return color&&/^#[0-9a-f]{6}$/i.test(color)?color:fallback}
function readableInk(color:string){const l=luminance(color),navy=luminance('#14213d');return (l+.05)/(navy+.05)>=4.5?'#14213d':1.05/(l+.05)>=4.5?'#ffffff':'#000000'}
export function brandPalette(color:string,theme:string,menuBackground?:string,menuActiveColor?:string,buttonColor?:string,logoBackground?:string){
 const valid=validColor(color,'#14213d'),ink=readableInk(valid),l=luminance(valid),il=luminance(ink);
 const menu=validColor(menuBackground,theme==='LIGHT'?'#ffffff':'#14213d'),menuInk=readableInk(menu),active=validColor(menuActiveColor,'#fca311'),activeInk=readableInk(active);
 const button=validColor(buttonColor,valid),buttonInk=readableInk(button),logo=validColor(logoBackground,valid),logoInk=readableInk(logo);
 return {color:valid,ink,button,buttonInk,logo,logoInk,menu,menuInk,active,activeInk,muted:menuInk,line:luminance(menu)>.4?'#dfe7f2':'#384960',contrast:((Math.max(l,il)+.05)/(Math.min(l,il)+.05)).toFixed(1)};
}
export function monogram(name:string){return name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()||'M'}
export function brandLogo(s:SchoolBrand,kind='square',publicIdentity=false){return (publicIdentity?'/api/branding/logo?':'/api/school/identity/logo?')+new URLSearchParams({kind,v:String(s.version)})}

export function brandControls(s:{color:string;buttonColor?:string;logoBackground?:string}){
 const p=brandPalette(s.color,'DARK',undefined,undefined,s.buttonColor,s.logoBackground);
 return {'--button-color':p.button,'--button-ink':p.buttonInk,'--logo-background':p.logo,'--logo-ink':p.logoInk};
}

// Apply only the validated public palette; private settings never enter global styles.
export function applyBrandControls(s:SchoolBrand){
 for(const [name,value]of Object.entries(brandControls(s)))document.documentElement.style.setProperty(name,value);
}
