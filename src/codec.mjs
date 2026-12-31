// This function is embedded intact in the authenticated workspace. Keep all dependencies local.
export function installSheetCodec() {
  const N = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const P = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const enc = new TextEncoder(), MiB = 1024 * 1024;
  const maxRows = 100000, maxCols = 1024, maxCells = 1e6, maxTabs = 64;
  const stop = msg => { throw new Error(msg); };
  const limit = () => stop('文件内容过大。请按工作表或日期拆分，每表最多 10 万行、1024 列，合计最多 100 万格。');
  const badZip = () => stop('工作簿损坏、已加密或格式不受支持，请用 Excel 另存为普通 .xlsx 文件。');
  const text = (bytes, label = 'utf-8') => new TextDecoder(label, { fatal: true }).decode(bytes);
  const checkText = v => {
    if (v.length > 32767) stop('单元格内容超过 Excel 允许的长度，请检查分隔符或原始内容。');
    return v;
  };
  const colName = n => {
    let out = '';
    while (n) { n--; out = String.fromCharCode(65 + n % 26) + out; n = Math.floor(n / 26); }
    return out;
  };
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let x = n;
    for (let i = 0; i < 8; i++) x = (x & 1) ? (x >>> 1) ^ 0xedb88320 : (x >>> 1);
    crcTable[n] = x;
  }
  function crc(bytes) {
    let c = 0xffffffff;
    for (const b of bytes) c = (c >>> 8) ^ crcTable[(c ^ b) & 255];
    return (c ^ 0xffffffff) >>> 0;
  }

  function delimited(bytes, ext, full=false) {
    let src;
    const bomLE = bytes[0] === 255 && bytes[1] === 254;
    const bomBE = bytes[0] === 254 && bytes[1] === 255;
    let even = 0, odd = 0;
    for (let i = 0; i < Math.min(bytes.length, 2048); i++) {
      if (!bytes[i]) i % 2 ? odd++ : even++;
    }
    try {
      if (bomLE || odd > Math.max(4, even * 3)) src = text(bytes, 'utf-16le');
      else if (bomBE || even > Math.max(4, odd * 3)) src = text(bytes, 'utf-16be');
      else {
        try { src = text(bytes); }
        catch { src = text(bytes, 'gb18030'); }
      }
    } catch { stop('无法识别文字编码，请另存为 UTF-8 或 UTF-16。'); }
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(src)) stop('发现二进制内容，请检查文件格式。');
    src = src.replace(/\r\n?/g, '\n');
    // Detect separators outside quoted strings. A few report metadata rows may precede the header.
    const hint = src.match(/^sep=([,;\t])\n/i);
    const scores = new Map([[',',0],['\t',0],[';',0]]);
    let inText = false, lines = 0, seen = new Set();
    for (let i = 0; i < Math.min(src.length, 65536) && lines < 30; i++) {
      const ch = src[i];
      if (ch === '"') inText = !inText;
      if (inText) continue;
      if (ch === '\n') { seen.clear(); lines++; }
      if (scores.has(ch)) {
        scores.set(ch, scores.get(ch) + (seen.has(ch) ? 1 : 50));
        seen.add(ch);
      }
    }
    const sep = hint ? hint[1] : ext === 'tsv' || (ext === 'txt' && scores.get('\t') >= 50) ? '\t' : [...scores].sort((a,b) => b[1]-a[1])[0][0];
    const rows = hint ? [[]] : [];
    let row = [], value = '', quoted = false, closed = false, cells = 0;
    function push() {
      if (!full && (++cells > maxCells || row.length >= maxCols)) limit();
      row.push(full?value:checkText(value)); value = ''; closed = false;
    }
    for (let i = hint ? hint[0].length : 0; i < src.length; i++) {
      const ch = src[i];
      if (quoted) {
        if (ch !== '"') value += ch;
        else if (src[i+1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === sep || ch === '\n') {
        push();
        if (ch === '\n') {
          if (!full && rows.length >= maxRows) limit();
          rows.push(row); row = [];
        }
      } else if (ch === '"' && !value && !closed) quoted = true;
      else if (closed && !/\s/.test(ch)) stop('第 ' + (rows.length+1) + ' 行的引号与分隔符不匹配。');
      else if (!closed) value += ch;
      if (!full && value.length > 32767) checkText(value);
    }
    if (quoted) stop('文本中有未闭合的引号，请检查第 ' + (rows.length+1) + ' 行。');
    if (row.length || value || closed) { push(); rows.push(row); }
    if (!full && rows.length > maxRows) limit();
    return rows;
  }

  // Read only the workbook parts we use. Enforce both declared and streamed size limits.
  function parts(bytes,full=false) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = p => view.getUint16(p, true), u32 = p => view.getUint32(p, true);
    const files = new Map();
    let end = bytes.length - 22;
    for (; end >= 0 && end >= bytes.length - 65557; end--) {
      if (u32(end) === 0x06054b50 && end + 22 + u16(end+20) === bytes.length) break;
    }
    if (end < 0 || u32(end) !== 0x06054b50 || u32(end+4) || u16(end+8) !== u16(end+10)) badZip();
    const count = u16(end+10), central = u32(end+16);
    if (count > 4096 || central + u32(end+12) !== end) badZip();
    let p = central, total = 0;
    for (let i = 0; i < count; i++) {
      if (p+46 > end || u32(p) !== 0x02014b50 || (u16(p+8) & 1)) badZip();
      const nameLen = u16(p+28), size = u32(p+24), len = u32(p+20), start = u32(p+42);
      const path = text(bytes.subarray(p+46, p+46+nameLen));
      if (!path || path.startsWith('/') || path.includes('\\') || path.includes('\0') || path.split('/').includes('..') || files.has(path)) badZip();
      if (!full && /vbaProject\.bin$|^xl\/(activeX|embeddings)\//i.test(path)) stop('不能导入含宏或嵌入对象的文件，请另存纯数据表。');
      if (start+30 > central || u32(start) !== 0x04034b50 || (u16(start+6)&1) || u16(start+8) !== u16(p+10)) badZip();
      const offset = start + 30 + u16(start+26) + u16(start+28);
      if (offset+len > central || text(bytes.subarray(start+30,start+30+u16(start+26))) !== path) badZip();
      files.set(path, { method: u16(p+10), size, data: bytes.subarray(offset, offset+len), hash: u32(p+16) });
      p += 46 + nameLen + u16(p+30) + u16(p+32);
    }
    if (p !== end) badZip();
    return async (name, optional = false) => {
      const part = files.get(name);
      if (!part && optional) return null;
      if (!part) badZip();
      total += part.size;
      if (total > (full?256:80)*MiB || part.size > (full?128:48)*MiB) stop("工作簿解压超出安全内存范围，原始文件仍已保存。");
      let buf = part.data;
      if (part.method === 8) {
        if (typeof DecompressionStream === 'undefined') stop('请用新版 Chrome 或 Edge 打开压缩工作簿。');
        const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        buf = new Uint8Array(part.size);
        let pos = 0;
        while (true) {
          const { done, value } = await stream.read();
          if (done) break;
          if (pos + value.length > part.size) { await stream.cancel(); badZip(); }
          buf.set(value, pos); pos += value.length;
        }
        if (pos !== part.size) badZip();
      } else if (part.method !== 0) badZip();
      if (buf.length !== part.size || crc(buf) !== part.hash) badZip();
      const xml = text(buf);
      if (/<!DOCTYPE|<!ENTITY/i.test(xml)) badZip();
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) badZip();
      return doc;
    };
  }
  const nodes = (node, name) => node ? node.getElementsByTagNameNS('*',name) : [];
  const first = (node, name) => nodes(node,name)[0];
  function rich(node) {
    let out = '';
    for (const t of nodes(node,'t')) if (t.parentNode.localName !== 'rPh') out += t.textContent;
    return checkText(out.replace(/_x([a-fA-F\d]{4})_/g, (_,hex) => String.fromCharCode(parseInt(hex,16))));
  }
  function numberStyles(xml) {
    const codes = new Map();
    for (const n of nodes(xml,'numFmt')) codes.set(+n.getAttribute('numFmtId'), n.getAttribute('formatCode') || '');
    return Array.from(nodes(first(xml,'cellXfs'),'xf'), xf => {
      const id = +xf.getAttribute('numFmtId');
      const f = (codes.get(id)||'').replace(/"[^"]*"|\\.|_.|\*./g,'').split(';')[0].toLowerCase();
      const fmt = f.replace(/\[[^\]]*\]/g,'');
      if (id === 46 || /\[[hms]+\]/.test(f)) return 'elapsed';
      if (id === 22 || (/[yd]/.test(fmt) && /[hs]/.test(fmt))) return 'datetime';
      if ((id >= 18 && id <= 21) || [45,47].includes(id) || /[hs]/.test(fmt)) return 'time';
      if ((id >= 14 && id <= 17) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) || /[ydm]/.test(fmt)) return 'date';
      if (id === 9 || id === 10 || fmt.includes('%')) return 'percent';
      if (/^0{2,64}$/.test(fmt)) return fmt.length;
      return '';
    });
  }
  function formatted(raw, style, mac) {
    const value = Number(raw);
    if (!style || raw === '' || !Number.isFinite(value)) return raw;
    if (style === 'percent') return Number((value*100).toPrecision(15)) + '%';
    if (typeof style === 'number') return /^\d+$/.test(raw) ? raw.padStart(style,'0') : raw;
    if (value < 0 || value > 2958465.99999) return raw;
    const secs = Math.round(value*86400), days = Math.floor(secs/86400);
    const hours = style === 'elapsed' ? Math.floor(secs/3600) : Math.floor(secs/3600)%24;
    const clock = [hours,Math.floor(secs/60)%60,secs%60].map(n=>String(n).padStart(2,'0')).join(':');
    if (style === 'time' || style === 'elapsed') return clock;
    const date = !mac && days === 60 ? '1900-02-29' :
      new Date((days - (mac ? 24107 : days < 60 ? 25568 : 25569))*86400000).toISOString().slice(0,10);
    return date + (style === 'datetime' ? ' ' + clock : '');
  }
  async function workbook(bytes,full=false) {
    const xml = parts(bytes,full);
    const book = await xml('xl/workbook.xml');
    const rels = await xml('xl/_rels/workbook.xml.rels');
    const targets = new Map();
    for (const r of nodes(rels,'Relationship')) {
      if (!r.getAttribute('Type')?.endsWith('/worksheet')) continue;
      if (r.getAttribute('TargetMode') === 'External') badZip();
      let path = r.getAttribute('Target') || '';
      if (path.startsWith('/')) path = path.slice(1);
      else path = 'xl/' + path.replace(/^\.\//,'');
      if (!path.startsWith('xl/') || path.split('/').includes('..')) badZip();
      targets.set(r.getAttribute('Id'),path);
    }
    const mac = /^(1|true)$/i.test(first(book,'workbookPr')?.getAttribute('date1904') || '');
    const tabs = nodes(book,'sheet');
    if (!full && tabs.length > maxTabs) stop('单个文件最多支持 64 张工作表。');
    const strings = Array.from(nodes(await xml('xl/sharedStrings.xml',true),'si'),rich);
    const styles = numberStyles(await xml('xl/styles.xml',true));
    const out = [];
    let cells = 0, chars = 0, rowCount = 0;
    for (const tab of tabs) {
      const path = targets.get(tab.getAttributeNS(R,'id') || tab.getAttribute('r:id'));
      if (!path) continue; // chart sheets
      const doc = await xml(path);
      const name = tab.getAttribute('name') || 'Sheet' + (out.length+1);
      const rows = [], formulas=[], rawValues=[];
      for (const tr of nodes(first(doc,'sheetData'),'row')) {
        const index = Number(tr.getAttribute('r') || rows.length+1);
        if (!Number.isInteger(index) || index <= rows.length) badZip();
        rowCount += index - rows.length;
        if (index > 1048576 || (!full && (index > maxRows || rowCount > 250000))) limit();
        while (rows.length < index-1) rows.push([]);
        const row = [];
        for (const td of nodes(tr,'c')) {
          const ref = td.getAttribute('r');
          let col = row.length + 1;
          if (ref) {
            const m = /^([A-Z]{1,3})(\d+)$/.exec(ref);
            if (!m || +m[2] !== index) badZip();
            col = 0;
            for (const ch of m[1]) col = col*26 + ch.charCodeAt(0)-64;
          }
          if (col <= row.length) badZip();
          cells += col-row.length;
          if (col > 16384 || (!full && (col > maxCols || cells > maxCells))) limit();
          const type = td.getAttribute('t') || 'n', v = first(td,'v');
          let value = v?.textContent ?? '';
          const formula=first(td,'f'), address=ref||colName(col)+index;
          if(full&&formula)formulas.push({cell:address,formula:formula.textContent,attributes:Object.fromEntries(Array.from(formula.attributes,a=>[a.name,a.value])),cached:v?.textContent??null});
          if (!full && formula && (!v || !value && type === 'n')) stop(name+' 的 '+(ref || index+' 行')+' 公式无缓存值，请复制为值再上传。');
          if (type === 's' && value !== '') {
            if (!/^\d+$/.test(value) || strings[+value] == null) badZip();
            value = strings[+value];
          } else if (type === 'inlineStr') value = rich(first(td,'is'));
          else if (type === 'b' && value !== '') value = /^(1|true)$/i.test(value) ? 'TRUE' : 'FALSE';
          else if (type === 'n') value = formatted(value,styles[Number(td.getAttribute('s'))],mac);
          else if (type === 'e' && !full) stop(name+' 的 '+(ref || index+' 行')+' 含公式错误，请核对后再上传。');
          if(full && v && type!=='s' && v.textContent!==value)rawValues.push({cell:address,value:v.textContent,type,style:td.getAttribute('s')});
          chars += value.length;
          if (chars > (full?256:48)*MiB) limit();
          while (row.length < col-1) row.push('');
          row.push(checkText(value));
        }
        rows.push(row);
      }
      out.push(full?{name,rows,state:tab.getAttribute("state")||"visible",formulas,rawValues}:{name,rows});
    }
    if (!out.length) badZip();
    return out;
  }
  async function readFile(file,full=false) {
    if (!file?.size) stop('请选择非空报表文件。');
    if (!full && file.size > 20*MiB) stop('文件超过 20 MB，请分批上传。');
    const ext = file.name.toLowerCase().split('.').pop();
    if (!(full?['xlsx','xlsm','txt','csv','tsv']:['xlsx','txt','csv','tsv']).includes(ext)) stop('仅支持 .xlsx、.csv、.tsv 和 .txt，请将旧版 .xls 文件另存为 .xlsx。');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 208 && bytes[1] === 207) badZip();
    if (!['xlsx','xlsm'].includes(ext)) return [{ name: file.name.replace(/\.[^.]+$/,''), rows: delimited(bytes,ext,full) }];
    try { return await workbook(bytes,full); }
    catch (e) {
      if (e instanceof TypeError || e instanceof RangeError || e instanceof DOMException) badZip();
      throw e;
    }
  }

  function zip(entries) {
    const local = [], central = [];
    let offset = 0, centralLen = 0;
    for (const [name,source] of entries) {
      const file = enc.encode(name), data = enc.encode(source), hash = crc(data);
      const header = new Uint8Array(30+file.length), rec = new Uint8Array(46+file.length);
      const h = new DataView(header.buffer), c = new DataView(rec.buffer);
      h.setUint32(0,0x04034b50,true);
      h.setUint16(4,20,true); h.setUint16(12,33,true);
      h.setUint32(14,hash,true); h.setUint32(18,data.length,true); h.setUint32(22,data.length,true);
      h.setUint16(26,file.length,true); header.set(file,30);
      c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); rec.set(header.subarray(4,30),6);
      c.setUint32(42,offset,true); rec.set(file,46);
      local.push(header,data); central.push(rec); centralLen += rec.length;
      offset += header.length+data.length;
      if (offset > 128*MiB) limit();
    }
    const out = new Uint8Array(offset+centralLen+22);
    let pos = 0;
    for (const chunk of [...local,...central]) { out.set(chunk,pos); pos += chunk.length; }
    const end = new DataView(out.buffer,pos);
    end.setUint32(0,0x06054b50,true);
    end.setUint16(8,entries.length,true); end.setUint16(10,entries.length,true);
    end.setUint32(12,centralLen,true); end.setUint32(16,offset,true);
    return out;
  }
  const escape = value => checkText(String(value)).replace(/_x([0-9a-f]{4})_/gi,'_x005F_x$1_')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/\r/g,'&#13;');
  function worksheet(rows) {
    const widths = [], lines = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], fields = [];
      for (let j = 0; j < row.length; j++) {
        const value = row[j];
        const label = value == null ? '' : String(value);
        widths[j] = Math.max(widths[j] || 13,Math.min(48, 3+label.slice(0,48).replace(/[^\x00-\x7f]/g,'aa').length));
        if (value == null || value === '') {
          if (j === row.length-1) fields.push('<c r="'+colName(j+1)+(i+1)+'"/>');
          continue;
        }
        const start = '<c r="'+colName(j+1)+(i+1)+'" s="'+(i ? 2 : 1)+'"';
        if (typeof value === 'number') {
          if (!Number.isFinite(value)) stop('请将无效数字改为空值。');
          fields.push(start+'><v>'+value+'</v></c>');
        } else {
          // Excel inline strings remain text even if they start with =, +, - or @.
          fields.push(start+' t="inlineStr"><is><t xml:space="preserve">'+escape(label)+'</t></is></c>');
        }
      }
      lines.push('<row r="'+(i+1)+'"'+(i?'':' ht="25" customHeight="1"')+'>'+fields.join('')+'</row>');
    }
    const range = 'A1:'+colName(widths.length || 1)+Math.max(1,rows.length);
    return '<worksheet xmlns="'+N+'"><dimension ref="'+range+'"/><sheetViews><sheetView workbookViewId="0">'+
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
      (widths.length ? '<cols>'+widths.map((w,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols>' : '')+
      '<sheetData>'+lines.join('')+'</sheetData>'+(rows[0]?.length ? '<autoFilter ref="'+range+'"/>' : '')+'</worksheet>';
  }
  function buildXlsx(sheets) {
    if (!Array.isArray(sheets) || !sheets.length || sheets.length > maxTabs) stop('请提供 1–64 张工作表。');
    const names = new Set(), tabs = [], links = [], types = [], entries = [];
    let cells = 0;
    const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const rel = (id,type,path) => '<Relationship Id="rId'+id+'" Type="'+R+'/'+type+'" Target="'+path+'"/>';
    const content = (name,kind) => '<Override PartName="/xl/'+name+'" ContentType="'+mime+kind+'+xml"/>';
    const styles = '<styleSheet xmlns="'+N+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'+
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'+
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
      '<fill><patternFill patternType="solid"><fgColor rgb="FF16354F"/><bgColor indexed="64"/></patternFill></fill></fills>'+
      '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      '<cellXfs count="3"><xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0"/>'+
      '<xf xfId="0" numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>'+
      '<xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>'+
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    for (const [i, sheet] of sheets.entries()) {
      const id = i+1, path = 'worksheets/sheet'+id+'.xml';
      const base = String(sheet.name || '').replace(/[\\/?*:[\]\x00-\x1f]/g,'-').trim().replace(/^'+|'+$/g,'') || 'Sheet'+id;
      let name = base.slice(0,31).replace(/'+$/,'');
      for (let j=2; names.has(name.toLowerCase()); j++) name = base.slice(0,30-String(j).length)+'-'+j;
      names.add(name.toLowerCase());
      if (!Array.isArray(sheet.rows) || sheet.rows.length > maxRows) limit();
      for (const row of sheet.rows) {
        if (!Array.isArray(row) || row.length > maxCols) limit();
        cells += row.length;
        if (cells > maxCells) limit();
      }
      tabs.push('<sheet name="'+escape(name)+'" sheetId="'+id+'" r:id="rId'+id+'"/>');
      links.push(rel(id,'worksheet',path)); types.push(content(path,'worksheet'));
      entries.push(['xl/'+path,worksheet(sheet.rows)]);
    }
    entries.push(['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
      content('workbook.xml','sheet.main')+content('styles.xml','styles')+types.join('')+'</Types>']);
    entries.push(['_rels/.rels','<Relationships xmlns="'+P+'">'+rel(1,'officeDocument','xl/workbook.xml')+'</Relationships>']);
    entries.push(['xl/workbook.xml','<workbook xmlns="'+N+'" xmlns:r="'+R+'"><sheets>'+tabs.join('')+'</sheets></workbook>']);
    entries.push(['xl/_rels/workbook.xml.rels','<Relationships xmlns="'+P+'">'+links.join('')+rel(sheets.length+1,'styles','styles.xml')+'</Relationships>']);
    entries.push(['xl/styles.xml',styles]);
    return zip(entries);
  }
  function downloadXlsx(sheets, filename) {
    const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const url = URL.createObjectURL(new Blob([buildXlsx(sheets)],{ type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = /\.xlsx$/i.test(filename || '') ? filename : (filename || 'AI-2')+'.xlsx';
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  return {readFile,readFull:file=>readFile(file,true),downloadXlsx,buildXlsx};
}
