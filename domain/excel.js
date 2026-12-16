/* Small, dependency-free OOXML writer for numeric curves and their labels. */
(function(root,factory){
  const lib=factory();
  if(typeof module==='object'&&module.exports)module.exports=lib;
  else root.CPExcel=lib;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const encoder=new TextEncoder();
  const crcTable=Array.from({length:256},(_,i)=>{
    let n=i;
    for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);
    return n>>>0;
  });
  function checksum(bytes){
    let n=-1;
    for(const b of bytes)n=(n>>>8)^crcTable[(n^b)&255];
    return (n^-1)>>>0;
  }
  function join(parts){
    const result=new Uint8Array(parts.reduce((n,v)=>n+v.byteLength,0));
    let offset=0;
    for(const part of parts){result.set(part,offset);offset+=part.byteLength;}
    return result;
  }
  // ZIP method 0 is interoperable with Excel, LibreOffice and browser previews.
  function zip(entries){
    const body=[],directory=[];
    let offset=0;
    for(const [path,bytes] of entries){
      const name=encoder.encode(path),crc=checksum(bytes),n=bytes.byteLength;
      const local=new Uint8Array(30),v=new DataView(local.buffer);
      v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);
      v.setUint16(12,0x21,true);v.setUint32(14,crc,true);
      v.setUint32(18,n,true);v.setUint32(22,n,true);v.setUint16(26,name.byteLength,true);
      const central=new Uint8Array(46),c=new DataView(central.buffer);
      c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);
      central.set(local.subarray(4),6);c.setUint32(42,offset,true);
      directory.push(central,name);body.push(local,name,bytes);
      offset+=local.length+name.length+n;
      if(offset>0xffffffff)throw Error('工作簿过大，请分批导出。');
    }
    const end=new Uint8Array(22),e=new DataView(end.buffer);
    e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);
    e.setUint32(12,directory.reduce((n,v)=>n+v.byteLength,0),true);e.setUint32(16,offset,true);
    return join([...body,...directory,end]);
  }
  const xml=s=>String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,'')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const types='application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relations=items=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
    items.map(([type,file],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+file+'"/>').join('')+'</Relationships>';
  function column(index){
    let letters='';
    while(index>0){index--;letters=String.fromCharCode(65+index%26)+letters;index=Math.floor(index/26);}
    return letters;
  }
  function table({columns,rows}){
    if(!columns.length||columns.length>16384||rows.length>1048575)throw Error('数据超过 Excel 工作表范围，请分批导出或使用 CSV。');
    const refs=columns.map((_,i)=>column(i+1));
    const range='A1:'+refs.at(-1)+(rows.length+1);
    const parts=['<worksheet xmlns="'+ns+'"><dimension ref="'+range+'"/><sheetViews><sheetView workbookViewId="0">'+
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
      '<cols><col min="1" max="'+columns.length+'" width="22" customWidth="1"/></cols><sheetData>'];
    function row(values,n){
      let line='<row r="'+n+'">';
      for(let i=0;i<columns.length;i++){
        const value=values[i],attr=' r="'+refs[i]+n+'"';
        if(value==null)continue;
        if(typeof value==='number'){
          if(Number.isFinite(value))line+='<c'+attr+'><v>'+value+'</v></c>';
        }else line+='<c'+attr+(n===1?' s="1"':'')+' t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
      }
      parts.push(line+'</row>');
    }
    row(columns,1);
    rows.forEach((values,n)=>row(values,n+2));
    parts.push('</sheetData><autoFilter ref="'+range+'"/></worksheet>');
    return parts.join('');
  }
  const styles='<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'+
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF303842"/><bgColor indexed="64"/></patternFill></fill></fills>'+
    '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  function write(sheets){
    if(!sheets?.length)throw Error('当前没有可导出的曲线数据。');
    const files=[],names=new Set(),links=[],meta=[],refs=[];
    const add=(file,text)=>files.push([file,encoder.encode(header+text)]);
    const addType=(file,type)=>meta.push('<Override PartName="/xl/'+file+'" ContentType="'+types+type+'+xml"/>');
    add('_rels/.rels',relations([['officeDocument','xl/workbook.xml']]));
    addType('workbook.xml','sheet.main');
    sheets.forEach((s,i)=>{
      const clean=String(s.name||'数据').replace(/[\x00-\x1F\\/:*?\[\]']/g,' ').trim()||'数据';
      let name=clean.slice(0,31),j=1;
      while(names.has(name.toLowerCase())){const suffix=' '+(++j);name=clean.slice(0,31-suffix.length)+suffix;}
      names.add(name.toLowerCase());
      const target='worksheets/sheet'+(i+1)+'.xml';
      links.push(['worksheet',target]);addType(target,'worksheet');
      refs.push('<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>');
      add('xl/'+target,table(s));
    });
    links.push(['styles','styles.xml']);addType('styles.xml','styles');add('xl/styles.xml',styles);
    add('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+refs.join('')+'</sheets></workbook>');
    add('xl/_rels/workbook.xml.rels',relations(links));
    add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+meta.join('')+'</Types>');
    return zip(files);
  }
  return {write,zip};
});
