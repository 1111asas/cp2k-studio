// SPDX-License-Identifier: GPL-2.0-or-later
// Rebuild the offline example's metadata from the unmodified CP2K XYZ.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {parseXYZ} = require('../viewer/viewer.js');
const monitor = require('../domain/monitor.js');

function buildSample(text) {
  const {frames, symbols} = parseXYZ(text);
  // The full-system SUBSYS/CELL in the accompanying upstream test is 20 Å.
  // QMMM/CELL describes only the smaller electronic-structure region.
  const cell = [20, 20, 20];
  const atoms = [7, 10];
  if (symbols.length !== 15 || atoms.some(i => symbols[i - 1] !== 'O') || frames.length !== 12) {
    throw new Error('Expected the 12 reference configurations of 5H2O_adaptive.xyz');
  }
  const distance = frames.map((coords, i) => {
    const d = cell.map((length, k) => {
      const delta = coords[3 * (atoms[1] - 1) + k] - coords[3 * (atoms[0] - 1) + k];
      return delta - length * Math.round(delta / length);
    });
    return {x: i + 1, y: Number(Math.hypot(...d).toFixed(9))};
  });
  const sample = monitor.create().snapshot();
  sample.series.distance = distance;
  return Object.assign(sample, {
    title: '五水分子 · QM/MM', project: '5H2O_adaptive',
    source: '5H2O_adaptive.xyz', trajectory: '5H2O_adaptive.xyz',
    method: 'QM/MM', runType: 'REFTRAJ', status: 'loaded', completed: null,
    durationFs: null, periodic: 'XYZ', cell, atomCount: symbols.length, frameCount: frames.length,
    distanceLabel: 'O7 – O10 距离', distanceUnit: 'Å', distanceAtoms: atoms,
    log: ['CP2K 2026.2 · 5H2O_adaptive.xyz', '参考构型    O7 – O10 距离 (Å)',
      ...distance.map(({x,y}) => String(x).padStart(8) + '    ' + y.toFixed(3))].join('\n')
  });
}

if (require.main === module) {
  const xyz = fs.readFileSync(path.join(__dirname, '../viewer/sample.xyz'), 'utf8');
  fs.writeFileSync(path.join(__dirname, '../domain/sample.json'), JSON.stringify(buildSample(xyz), null, 2) + '\n');
}
module.exports = {buildSample};
