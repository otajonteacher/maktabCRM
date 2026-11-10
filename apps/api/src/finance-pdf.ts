import {maskedPhone} from './security-catalog';
import {securityWatermark,securityContext} from './security-context';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { deflateSync } from 'node:zlib';
// Only this bundled, licensed font is parsed. No uploaded font, URL, markup,
// JavaScript, attachment or caller-supplied PDF instruction is accepted.
let fontPromise: Promise<Buffer> | undefined;
const font = () => fontPromise ??= readFile(join(__dirname, '../resources/fonts/DejaVuSans.ttf'));
type PdfOptions={footer:string;maxLines:number;maxWrapped:number;cardGroups?:string[][]};
type PdfBrand={logo:Uint8Array|null;color:string};
export function receiptPdf(lines:string[],options?:PdfOptions,brand?:PdfBrand){return textPdf(lines,options,1200,12000,brand)}
// Exam exports have a separate bounded document budget; receipt limits stay intact.
export function examPdf(lines:string[]){return textPdf(lines,{footer:'Maktab · Imtihonlar',maxLines:12000,maxWrapped:30000},12000,30000)}
async function textPdf(lines: string[], options:PdfOptions|undefined,lineLimit:number,wrappedLimit:number,brand?:PdfBrand): Promise<Buffer> {
    const context=securityContext.getStore();if(context?.exporting)context.generatedRows=(context.generatedRows??0)+Math.max(0,lines.length-2);
    const watermark=securityWatermark();if(watermark)lines=lines.map(line=>line.replace(/\+?998[ ()-]*\d{2}[ ()-]*\d{3}[ ()-]*\d{2}[ ()-]*\d{2}/g,phone=>maskedPhone(phone)));if(watermark)options={footer:(options?.footer??'Ichki hujjat')+' · '+watermark,maxLines:options?.maxLines??100,maxWrapped:options?.maxWrapped??1000,...(options?.cardGroups?{cardGroups:options.cardGroups}:{})};
    const bytes = await font();
    if(brand?.logo&&brand.logo.length>1048576)throw new RangeError('Brand logo limit');
    const logo=brand?.logo?await sharp(brand.logo,{limitInputPixels:300000}).resize(500,70,{fit:'inside'}).flatten({background:'#ffffff'}).removeAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true}):null;
    const rgb=brand&&/^#[0-9a-f]{6}$/i.test(brand.color)?[1,3,5].map(i=>(parseInt(brand.color.slice(i,i+2),16)/255).toFixed(4)).join(' '):null;
    if (bytes.length > 2 * 1024 * 1024 || lines.length > Math.min(options?.maxLines??100,lineLimit))
        throw new RangeError('Receipt limit');
    const tables = new Map<string, number>();
    for (let i = 0; i < bytes.readUInt16BE(4); i++) {
        const at = 12 + i * 16;
        tables.set(bytes.toString('ascii', at, at + 4), bytes.readUInt32BE(at + 8));
    }
    const head = tables.get('head')!, hhea = tables.get('hhea')!, hmtx = tables.get('hmtx')!, cmap = tables.get('cmap')!, units = bytes.readUInt16BE(head + 18), metrics = bytes.readUInt16BE(hhea + 34);
    let map = 0;
    for (let i = 0; i < bytes.readUInt16BE(cmap + 2); i++) {
        const at = cmap + 4 + i * 8, offset = cmap + bytes.readUInt32BE(at + 4), format = bytes.readUInt16BE(offset);
        if (format === 12) {
            map = offset;
            break;
        }
        if (format === 4)
            map = offset;
    }
    function glyph(code: number) {
        if (bytes.readUInt16BE(map) === 12) {
            let low = 0, high = bytes.readUInt32BE(map + 12) - 1;
            while (low <= high) {
                const mid = (low + high) >>> 1, at = map + 16 + mid * 12, start = bytes.readUInt32BE(at), end = bytes.readUInt32BE(at + 4);
                if (code < start)
                    high = mid - 1;
                else if (code > end)
                    low = mid + 1;
                else
                    return bytes.readUInt32BE(at + 8) + code - start;
            }
            return 0;
        }
        const count = bytes.readUInt16BE(map + 6) / 2, end = map + 14, start = end + count * 2 + 2, delta = start + count * 2, range = delta + count * 2;
        for (let i = 0; i < count; i++) {
            if (code > bytes.readUInt16BE(end + i * 2) || code < bytes.readUInt16BE(start + i * 2))
                continue;
            const r = bytes.readUInt16BE(range + i * 2), d = bytes.readInt16BE(delta + i * 2);
            if (!r)
                return (code + d) & 65535;
            const g = bytes.readUInt16BE(range + i * 2 + r + 2 * (code - bytes.readUInt16BE(start + i * 2)));
            return g ? (g + d) & 65535 : 0;
        }
        return 0;
    }
    const width = (g: number) => Math.round(bytes.readUInt16BE(hmtx + Math.min(g, metrics - 1) * 4) * 1000 / units), used = new Map<number, string>();
    const encode = (text: string) => [...text].map(c => { const g = glyph(c.codePointAt(0)!); used.set(g, c); return g.toString(16).padStart(4, '0'); }).join('');
    const wrapped: string[] = [];
    for (const raw of lines) {
        const clean = raw.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ');
        let line = '', size = 0;
        for (const c of clean) {
            const w = width(glyph(c.codePointAt(0)!)) * 11 / 1000;
            if (size + w > 500) {
                wrapped.push(line);
                line = '';
                size = 0;
            }
            line += c;
            size += w;
        }
        wrapped.push(line);
    }
    if (wrapped.length > Math.min(options?.maxWrapped??160,wrappedLimit))
        throw new RangeError('Receipt limit');
    const chunks: Array<string[]> = [];
    const perPage=logo?38:43;
    for (let i = 0; i < wrapped.length; i += perPage)
        chunks.push(wrapped.slice(i, i + perPage));
    let pageStreams = chunks.map((chunk, index) => 'BT /F1 11 Tf 44 '+(logo?710:790)+' Td 16 TL ' + chunk.map((line, i) => (i ? 'T* ' : '') + '<' + encode(line) + '> Tj').join('\n') + '\nET\nBT /F1 9 Tf 44 30 Td <' + encode((options?.footer??'Ichki kvitansiya')+' · ' + (index + 1) + ' / ' + chunks.length) + '> Tj ET');
    if(options?.cardGroups){
        if(!options.cardGroups.length||options.cardGroups.length>50)throw new RangeError('Card limit');
        const cards=options.cardGroups.map(group=>{
            if(group.length>10||group.some(s=>s.length>500))throw new RangeError('Card limit');
            const result:string[]=[];
            for(const raw of group){let line='',size=0;for(const c of raw.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ')){const w=width(glyph(c.codePointAt(0)!))*9/1000;if(size+w>228){result.push(line);line='';size=0}line+=c;size+=w}result.push(line)}
            if(result.length>21)throw new RangeError('Card limit');
            return result;
        });
        pageStreams=[];
        const compact=cards.every(card=>card.length<=11),perPage=compact?10:6,height=compact?139:239,step=compact?151:251;
        for(let start=0;start<cards.length;start+=perPage){
            let content='';
            cards.slice(start,start+perPage).forEach((card,index)=>{
                const x=30+(index%2)*273,y=797-height-Math.floor(index/2)*step;
                content+='q 0.99 0.98 1 rg '+x+' '+y+' 259 '+height+' re f Q\n';
                content+='q 0.76 0.72 0.86 RG 0.6 w [3 3] 0 d '+x+' '+y+' 259 '+height+' re S Q\n';
                content+='BT /F1 '+(compact?9:8)+' Tf '+(x+14)+' '+(y+height-19)+' Td '+(compact?11:10)+' TL '+card.map((line,i)=>(i?'T* ':'')+'<'+encode(line)+'> Tj').join('\n')+' ET\n';
            });
            content+='BT /F1 7 Tf 30 30 Td <'+encode(options.footer+' · '+(start/perPage+1)+' / '+Math.ceil(cards.length/perPage))+'> Tj ET';
            pageStreams.push(content);
        }
    }
    const hex = (text: string) => { const b = Buffer.from(text, 'utf16le'); b.swap16(); return b.toString('hex'); };
    const mappings = [...used].map(([g, c]) => '<' + g.toString(16).padStart(4, '0') + '> <' + hex(c) + '>');
    let unicode = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /ReceiptUnicode def /CMapType 2 def 1 begincodespacerange <0000> <ffff> endcodespacerange\n';
    for (let i = 0; i < mappings.length; i += 100) {
        const part = mappings.slice(i, i + 100);
        unicode += part.length + ' beginbfchar\n' + part.join('\n') + '\nendbfchar\n';
    }
    unicode += 'endcmap CMapName currentdict /CMap defineresource pop end end';
    const objects: Buffer[] = [];
    const add = (data: string | Buffer) => { objects.push(typeof data === 'string' ? Buffer.from(data, 'ascii') : data); return objects.length; };
    const stream = (data: Buffer, extra = '') => { const zipped = deflateSync(data); return Buffer.concat([Buffer.from('<< /Length ' + zipped.length + ' /Filter /FlateDecode ' + extra + ' >>\nstream\n'), zipped, Buffer.from('\nendstream')]); };
    const catalog = add(''), pages = add(''), fontFile = add(stream(bytes, '/Length1 ' + bytes.length));
    const scale = (n: number) => Math.round(n * 1000 / units), bbox = [0, 1, 2, 3].map(i => scale(bytes.readInt16BE(head + 36 + i * 2))).join(' ');
    const descriptor = add('<< /Type /FontDescriptor /FontName /DejaVuSans /Flags 32 /FontBBox [' + bbox + '] /ItalicAngle 0 /Ascent ' + scale(bytes.readInt16BE(hhea + 4)) + ' /Descent ' + scale(bytes.readInt16BE(hhea + 6)) + ' /CapHeight 730 /StemV 80 /FontFile2 ' + fontFile + ' 0 R >>');
    const cid = add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /DejaVuSans /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ' + descriptor + ' 0 R /CIDToGIDMap /Identity /DW 600 /W [' + [...used.keys()].map(g => g + ' [' + width(g) + ']').join(' ') + '] >>');
    const toUnicode = add(stream(Buffer.from(unicode, 'ascii'))), type0 = add('<< /Type /Font /Subtype /Type0 /BaseFont /DejaVuSans /Encoding /Identity-H /DescendantFonts [' + cid + ' 0 R] /ToUnicode ' + toUnicode + ' 0 R >>');
    const logoId=logo?add(stream(logo.data,'/Type /XObject /Subtype /Image /Width '+logo.info.width+' /Height '+logo.info.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8')):null;
    if(brand&&!options?.cardGroups)pageStreams=pageStreams.map(content=>(rgb?'q '+rgb+' rg 44 817 507 4 re f Q\n':'')+(logo?'q '+logo.info.width+' 0 0 '+logo.info.height+' 44 735 cm /BrandLogo Do Q\n':'')+content);
    const pageIds = pageStreams.map(content => { const c = add(stream(Buffer.from(content, 'ascii'))); return add('<< /Type /Page /Parent ' + pages + ' 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ' + type0 + ' 0 R >> '+(logoId?'/XObject << /BrandLogo '+logoId+' 0 R >> ':'')+' >> /Contents ' + c + ' 0 R >>'); });
    objects[catalog - 1] = Buffer.from('<< /Type /Catalog /Pages ' + pages + ' 0 R >>');
    objects[pages - 1] = Buffer.from('<< /Type /Pages /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>');
    const out = [Buffer.from('%PDF-1.7\n%\xff\xff\xff\xff\n', 'binary')], offsets = [0];
    let length = out[0].length;
    objects.forEach((object, i) => { offsets.push(length); const part = Buffer.concat([Buffer.from((i + 1) + ' 0 obj\n'), object, Buffer.from('\nendobj\n')]); out.push(part); length += part.length; });
    const xref = length;
    out.push(Buffer.from('xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' + offsets.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + catalog + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'));
    return Buffer.concat(out);
}
