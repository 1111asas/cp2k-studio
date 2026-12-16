// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parseXYZ} = require('../viewer/viewer.js');
const {buildSample} = require('./sample-metadata.cjs');
const sample = require('../domain/sample.json');
const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

test('CP2K reference configurations retain atom order and measured distances', () => {
  const text = read('viewer', 'sample.xyz');
  const {meta, symbols} = parseXYZ(text);
  assert.equal(meta.frames, 12);
  assert.equal(meta.atoms, 15);
  assert.deepEqual(symbols, Array(5).fill(['O','H','H']).flat());
  assert.deepEqual(sample, buildSample(text));
  assert.equal(sample.periodic, 'XYZ');
  assert.deepEqual(sample.cell, [20,20,20]);
  assert.deepEqual(sample.series.distance, [4,2,3,3.55,4.1,3.45,3.1,2.45,2.1,4,4,4]
    .map((y,i) => ({x:i+1, y})));
  assert.equal(sample.status, 'loaded');
  for (const key of ['step', 'timeFs', 'completed', 'durationFs', 'temperature', 'energy', 'etaSeconds']) {
    assert.equal(sample[key], null, key);
  }
  assert.deepEqual(Object.keys(sample.series).filter(k => sample.series[k].length), ['distance']);
});

for (const [name,atoms] of [['H2O',3], ['H2O-32',96]]) {
  test(name + ' contains its native input and matching H/O basis and potential data', () => {
    const file = filename => read('examples', name, filename);
    const input = file(name + '.inp');
    assert.match(input, /RUN_TYPE\s+MD\b/);
    const coords = input.match(/&COORD\s+([\s\S]+?)&END COORD/)[1].trim();
    assert.equal(coords.split(/\r?\n/).length, atoms);
    const data = new Map(Array.from(input.matchAll(/(BASIS_SET|POTENTIAL)_FILE_NAME\s+(\S+)/g),
      ([,type,filename]) => [type, file(filename)]));
    assert.equal(data.size, 2);
    const kinds = [...input.matchAll(/&KIND\s+(\w+)\s+([\s\S]+?)&END KIND/g)];
    assert.deepEqual(kinds.map(([,element]) => element).sort(), ['H','O']);
    for (const [,element,kind] of kinds) {
      for (const [type,db] of data) {
        const key = kind.match(new RegExp(type + '\\s+(\\S+)'))[1];
        assert.ok(db.split(/\r?\n/).some(line => {
          const [symbol, ...labels] = line.trim().split(/\s+/);
          return symbol === element && labels.includes(key);
        }), [name,element,type,key].join(' '));
      }
    }
  });
}
