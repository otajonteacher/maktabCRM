import {parentPort,workerData} from 'node:worker_threads';
import sharp from 'sharp';
const {SaxesParser}=require('saxes');
// SVG is parsed with a narrow drawing-only vocabulary before reaching librsvg.
function checkSvg(bytes:Buffer){
 const source=bytes.toString('utf8');if(/<!|<\?|&/i.test(source.replace(/^\s*<\?xml[^?]*\?>/i,'')))throw Error('SVG');
 const elements=new Set(['svg','g','path','rect','circle','ellipse','line','polyline','polygon','defs','linearGradient','radialGradient','stop','clipPath','title','desc']);
 const attrs=new Set(['xmlns','viewBox','width','height','x','y','x1','x2','y1','y2','cx','cy','r','rx','ry','d','points','fill','fill-rule','fill-opacity','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-opacity','opacity','transform','id','offset','stop-color','stop-opacity','gradientUnits','gradientTransform','clip-path','version']);
 let count=0;const parser=new SaxesParser();parser.on('opentag',(n:{name:string;attributes:Record<string,string>})=>{if(++count>3000||!elements.has(n.name))throw Error('SVG');for(const [key,value]of Object.entries(n.attributes)){if(!attrs.has(key)||value.length>100000||(/url\s*\(/i.test(value)&&!/^url\(#[a-zA-Z0-9_-]+\)$/.test(value)))throw Error('SVG');if(key==='xmlns'&&value!=='http://www.w3.org/2000/svg')throw Error('SVG')}});parser.on('error',()=>{throw Error('SVG')});parser.write(source).close();
}
async function run(){
 const bytes=Buffer.from(workerData.bytes);if(bytes.length>1048576)throw Error('SIZE');
 const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpg=bytes[0]===255&&bytes[1]===216,webp=bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP',svg=/^\s*(?:<\?xml[^?]*\?>\s*)?<svg(?:\s|>)/i.test(bytes.toString('utf8',0,200));
 if(!png&&!jpg&&!webp&&!svg)throw Error('FORMAT');if(svg)checkSvg(bytes);
 sharp.cache(false);sharp.concurrency(1);
 const options={limitInputPixels:16000000,animated:false},meta=await sharp(bytes,options).metadata();
 if(!meta.width||!meta.height||meta.width>4096||meta.height>4096||(meta.pages??1)>1)throw Error('DIMENSIONS');
 const wide=workerData.kind==='wide';const result=await sharp(bytes,options).rotate().resize(wide?768:384,wide?192:384,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).png().toBuffer();
 const icon=wide?null:await sharp(result).resize(64,64).png().toBuffer(),stats=await sharp(result).stats(),color='#'+[stats.dominant.r,stats.dominant.g,stats.dominant.b].map(n=>n.toString(16).padStart(2,'0')).join('');
 bytes.fill(0);parentPort!.postMessage({bytes:result,icon,color});
}
run().catch(()=>parentPort!.postMessage({error:true}));
