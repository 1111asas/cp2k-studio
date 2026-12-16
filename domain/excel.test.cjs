'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {write}=require('./excel.js');

function xmlParts(bytes){
  const files=new Map(),data=Buffer.from(bytes);
  assert.equal(data.readUInt32LE(data.length-22),0x06054b50);
  let at=data.readUInt32LE(data.length-6);
  for(let n=0;n<data.readUInt16LE(data.length-12);n++){
    assert.equal(data.readUInt32LE(at),0x02014b50);
    const len=data.readUInt32LE(at+20),nameLen=data.readUInt16LE(at+28),local=data.readUInt32LE(at+42);
    assert.equal(data.readUInt32LE(local),0x04034b50);
    assert.equal(data.readUInt16LE(local+8),0);
    const start=local+30+nameLen;
    files.set(data.toString('utf8',at+46,at+46+nameLen),data.toString('utf8',start,start+len));
    at+=46+nameLen;
  }
  return files;
}
test('Excel workbook stores typed numeric points, safe labels, missing values and unique sheet names',()=>{
  const t={name:'温度 / K',columns:['核步','a&b','x<y','来源'],rows:[[13,1.2e-8,null,'=SUM(A1:A2)'],[14,0,NaN,'轨迹一']]};
  const w=xmlParts(write([t,{...t,name:'温度 / K'}]));
  assert.match(w.get('[Content_Types].xml'),/spreadsheetml\.sheet\.main\+xml/);
  const workbook=w.get('xl/workbook.xml');
  assert.match(workbook,/sheet name="温度   K"/);
  assert.match(workbook,/sheet name="温度   K 2"/);
  const xml=w.get('xl/worksheets/sheet1.xml');
  assert.match(xml,/a&amp;b/);assert.match(xml,/x&lt;y/);
  assert.match(xml,/<c r="B2"><v>1\.2e-8<\/v><\/c>/);
  assert.match(xml,/<c r="B3"><v>0<\/v>/);
  assert.match(xml,/inlineStr"><is><t xml:space="preserve">=SUM/);
  assert.doesNotMatch(xml,/<f>|NaN|<c r="C[23]"/);
  assert.match(xml,/<autoFilter ref="A1:D3"/);
});
test('Excel worksheet limits fail explicitly before generation',()=>{
  assert.throws(()=>write([]),/没有/);
  assert.throws(()=>write([{name:'too large',columns:['x'],rows:{length:1048576}}]),/超过 Excel/);
});
