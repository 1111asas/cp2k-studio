'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {gunzipSync}=require('node:zlib');
const S=require('./schema.js'),I=require('./inputs.js');
const exported=gunzipSync(readFileSync(join(__dirname,'bundled.xml.gz'))).toString('utf8');
const schema=S.parse(exported);
const kw=p=>schema.keywords.find(k=>k.path===p), section=p=>schema.sections.find(s=>s.path===p);
const scf='FORCE_EVAL/DFT/SCF',kind='FORCE_EVAL/SUBSYS/KIND';

test('official release has named sections, aliases, LibXC parameters and units',()=>{
  assert.match(schema.version,/2026\.2/);assert.equal(schema.sections.length,9983);
  assert.equal(schema.keywords.length,75620);
  assert.deepEqual(kw('GLOBAL/PROJECT_NAME').alias,['PROJECT']);
  assert.equal(kw('FORCE_EVAL/DFT/MGRID/CUTOFF').unit,'Ry');
  assert.equal(schema.revision,'67b5da876d');
  assert.ok(S.search(schema,'_PP[0]').some(k=>k.name==='_PP[0]'));
  assert.equal(kw(kind+'/SECTION_PARAMETERS').type,'word');
  assert.ok(kw(kind+'/POTENTIAL'));assert.ok(section(kind+'/POTENTIAL'));
});
test('search supports aliases, Chinese hints and complete source paths',()=>{
  assert.equal(S.search(schema,'project')[0].path,'GLOBAL/PROJECT_NAME');
  assert.equal(S.search(schema,'初始猜测')[0].name,'SCF_GUESS');
  assert.equal(S.search(schema,'&FORCE_EVAL / DFT / SCF / MAX_SCF')[0].path,scf+'/MAX_SCF');
  assert.ok(S.search(schema,'网格层数').some(k=>k.name==='NGRIDS'));
});
test('newly registered fields are available without specific UI code; XML references never become keywords',()=>{
  const xml='<CP2K_INPUT><CP2K_VERSION>custom</CP2K_VERSION><SECTION repeats="yes"><NAME>ABC</NAME><REFERENCE><NAME>BOOK</NAME></REFERENCE><KEYWORD repeats="no"><NAME type="default">EXPERIMENT</NAME><DATA_TYPE kind="real"><N_VAR>2</N_VAR></DATA_TYPE><DESCRIPTION>A &amp; B</DESCRIPTION><DEFAULT_UNIT>eV</DEFAULT_UNIT></KEYWORD></SECTION></CP2K_INPUT>';
  const next=S.parse(xml),field=next.keywords[0];
  assert.equal(field.description,'A & B');assert.equal(field.n,2);
  assert.equal(S.search(next,'EXPERIMENT')[0].path,'ABC/EXPERIMENT');
  assert.equal(S.patch(S.document(''),field,{},'[eV] -0.75 2D-3').text,'&ABC\n  EXPERIMENT [eV] -0.75 2D-3\n&END ABC\n');
  assert.throws(()=>S.parse(xml.slice(0,-9)),/完整|匹配/);
  assert.throws(()=>S.parse('<!DOCTYPE CP2K_INPUT [<!ENTITY x "data">]>'+xml),/纯 XML/);
});
test('editing second FORCE_EVAL and second KIND preserves mixed case, alias, quotes, comments and exact whitespace',()=>{
  const base='&FORCE_EVAL\r\n  &SUBSYS\r\n    &KIND H\r\n      BASIS_SET A\r\n    &END KIND\r\n    &KIND O\r\n      BASIS_SET A\r\n      BASIS_SET AUX_FIT D\r\n    &END KIND\r\n  &END SUBSYS\r\n&END FORCE_EVAL\r\n';
  const src=base+base.replace('AUX_FIT D','AUX_FIT D     ! target').replace('BASIS_SET AUX','basis_set   AUX')+'@INCLUDE "extras.inc"\r\n';
  const node=kw(kind+'/BASIS_SET'),choices={FORCE_EVAL:1,[kind]:1,[node.path]:1};
  const d=S.document(src);assert.deepEqual(d.errors,[]);
  const result=S.patch(d,node,choices,'AUX_FIT C');
  assert.equal(result.text,src.replace('AUX_FIT D     !','AUX_FIT C     !'));
  assert.equal(result.before,'      basis_set   AUX_FIT D     ! target');
  assert.equal(result.after,'      basis_set   AUX_FIT C     ! target');
  const global='&global\n    project = "a#b"   # test\n&end';
  assert.equal(S.patch(S.document(global),kw('GLOBAL/PROJECT_NAME'),{},'"D!"').text,global.replace('"a#b"','"D!"'));
});
test('create missing ancestors, edit and delete a repeated section without touching another instance',()=>{
  const t=I.template,k=kw(scf+'/MAX_SCF');
  const addition=S.patch(S.document(""),k,{},'14');
  assert.match(addition.text,/MAX_SCF 14/);
  const newKind=S.patch(S.document(t),section(kind),{[kind]:2},'O2');
  assert.match(newKind.text,/&KIND O2/);
  const name=S.patch(S.document(newKind.text),kw(kind+'/SECTION_PARAMETERS'),{[kind]:2},'O3');
  assert.equal(name.text,newKind.text.replace('&KIND O2','&KIND O3'));
  assert.equal(S.patch(S.document(name.text),section(kind),{[kind]:2},'','remove').text,t);
});
test('unit-qualified numerics, repeated defaults and implicit booleans can be edited',()=>{
  const t=I.template;
  const changed=S.patch(S.document(t),kw('FORCE_EVAL/DFT/MGRID/CUTOFF'),{},'[Ry] 8.0D+02');
  assert.equal(changed.text,t.replace('CUTOFF 200','CUTOFF [Ry] 8.0D+02'));
  const coords=kw('FORCE_EVAL/SUBSYS/COORD/DEFAULT_KEYWORD');
  const rows=S.resolve(S.document(t),coords);assert.equal(rows.records.length,3);
  const edited=S.patch(S.document(t),coords,{[coords.path]:1},'H 0 0 1');
  assert.equal(edited.text,t.replace(rows.records[1].raw,'H 0 0 1'));
  const src='&FORCE_EVAL\n &DFT\n  UKS  ! implicit\n &END DFT\n&END FORCE_EVAL\n';
  assert.equal(S.patch(S.document(src),kw('FORCE_EVAL/DFT/UKS'),{},'F').text,src.replace('UKS','UKS F'));
});
test('invalid values, directives and multi-line assignments are never silently rewritten',()=>{
  const node=kw('GLOBAL/RUN_TYPE');
  assert.throws(()=>S.patch(S.document(I.template),node,{},'WRONG'),/枚举/);
  assert.throws(()=>S.patch(S.document(I.template),kw(scf+'/MAX_SCF'),{},'abc'),/integer/);
  assert.throws(()=>S.patch(S.document(I.template),node,{},'MD\nPROJECT xx'),/单行/);
  for(const t of ['@IF TEST\nRUN_TYPE MD\n@ENDIF','RUN_TYPE '+String.fromCharCode(36)+'{TYPE}','RUN_TYPE MD \\\n  EXTRA']){
    assert.throws(()=>S.patch(S.document('&GLOBAL\n'+t+'\n&END GLOBAL'),node,{},'ENERGY'),/变量|续行/);
  }
  assert.throws(()=>S.patch(S.document('&GLOBAL\n&END DFT'),node,{},'MD'),/不匹配/);
});

