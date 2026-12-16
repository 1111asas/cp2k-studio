/* CP2K text stream monitor. No file access and no solver control. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CPMonitor = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const N = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?`;
  const NUM = new RegExp('^' + N + '$');
  // CP2K can print a method and its mixing parameter with no separating space.
  // Count the last four columns back from the end (time, convergence, E, dE).
  const ROW = new RegExp(String.raw`^\s*(\d+)\s+([a-zA-Z][^|]{0,60}?)\s+(${N})\s+(${N})\s+(${N})\s+(${N}|\*+)\s*$`);
  const mdValue = new RegExp(String.raw`^MD\|\s+([A-Za-z ]+?)\s*\[([^\]]+)\]\s+(${N})(?:\s|$)`, 'i');
  const mdFields = {
    'time fs':'timeFs','cpu time per md step s':'secondsPerStep','potential energy hartree':'energy',
    'kinetic energy hartree':'kineticEnergy','total kinetic energy hartree':'kineticEnergy',
    'temperature k':'temperature','total temperature k':'temperature','conserved quantity hartree':'conservedEnergy',
    'energy drift per atom k':'energyDrift','pressure bar':'pressure','cell volume ang^3':'cellVolume'
  };
  const energyLine = new RegExp(String.raw`^ENERGY\|.*?\[(?:hartree|a\.u\.)\]\s*(?:=\s*)?(${N})\s*$`, 'i');
  const valid = n => n !== null && n !== '' && n !== undefined && Number.isFinite(+n);
  const number = s => Number(s.replace(/[dD]/, 'E'));
  function median(values) {
    if (!values.length) return null;
    const a = values.slice().sort((x, y) => x - y);
    return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
  }
  function create(opts = {}) {
    const explicitStart = valid(opts.startStep) && +opts.startStep >= 0;
    const explicitTotal = valid(opts.totalSteps) && +opts.totalSteps > 0;
    const cap = valid(opts.maxPoints) ? Math.min(100000, Math.max(32, Math.floor(+opts.maxPoints))) : 4096;
    let pending = '', timings = [], lastTimedStep = null, inEner = opts.format === 'ener';
    let inScf = false, hasMD = false, hasMDEnergy = false, observedRows = 0;
    let lastEnergyOrder = 0;
    const series = {
      energy: [], temperature: [], kineticEnergy: [], totalEnergy: [], conservedEnergy: [], timeFs: [],
      energyDrift: [], pressure: [], cellVolume: [], scfEnergy: [], scfDelta: [], scfSeconds: [],
      residual: [], scf: [], secondsPerStep: []
    };
    const s = {
      status: 'idle', step: null, completed: 0, total: explicitTotal ? Math.floor(+opts.totalSteps) : null,
      startStep: explicitStart ? Math.floor(+opts.startStep) : null, progress: null,
      etaSeconds: null, secondsPerStep: null, timeFs: null, temperature: null, energy: null,
      energyLabel: '势能', energyUnit: 'Ha', residual: null, residualKind: null, residualLabel: 'SCF 收敛指标',
      runType: null, scfIteration: null, scfCycle: 0, scfCycleRows: 0, scfConverged: null, scfConvergence: null, scfEnergy: null,
      kineticEnergy:null,totalEnergy:null,conservedEnergy:null,energyDrift:null,pressure:null,cellVolume:null,
      warnings: 0, lastWarning: null,
      diagnostic: null, error: null
    };
    function push(key, x, y, attributes) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const a = series[key], prev = a[a.length - 1];
      const point = attributes ? { x, y, ...attributes } : { x, y };
      if (prev && prev.x === x) a[a.length - 1] = point;
      else a.push(point);
      if (a.length > cap) a.splice(0, Math.max(1, Math.floor(cap / 8)));
    }
    function mdStep(x) {
      hasMD = true;
      if (x !== s.step) {
        for (const key of ['timeFs','energy','kineticEnergy','totalEnergy','conservedEnergy','energyDrift','pressure','cellVolume','temperature']) s[key] = null;
      }
      if (s.startStep === null) s.startStep = Math.max(0, x - 1);
      s.runType = 'MD';
      s.step = x;
      s.completed = Math.max(0, x - s.startStep);
    }
    function mdDatum(key, y) {
      if (!Number.isFinite(y) || s.step === null) return;
      if (key === 'secondsPerStep') {
        if (y <= 0) return;
        if (lastTimedStep === s.step) timings.pop();
        timings.push(y);
        if (timings.length > 5) timings.shift();
        lastTimedStep = s.step;
        s.secondsPerStep = median(timings);
      } else {
        if (key === 'energy' && !hasMDEnergy) {
          hasMDEnergy = true;
          series.energy.length = 0;
          s.energyLabel = '势能';
        }
        s[key] = y;
      }
      if (series[key]) push(key, s.step, y);
      // The .ener conserved quantity can include thermostat/barostat terms.
      // The mechanical sum uses only kinetic and potential energy from the same MD step.
      if ((key==='energy'||key==='kineticEnergy') && Number.isFinite(s.energy) && Number.isFinite(s.kineticEnergy)) {
        s.totalEnergy=s.energy+s.kineticEnergy;
        push('totalEnergy',s.step,s.totalEnergy);
      }
    }
    function enerRow(line) {
      // Format I10,6F20.9. Adjacent negative/large fields may touch.
      const first = line.slice(0, 10).trim();
      const cols = line.length === 130 && /^\d+$/.test(first)
        ? [first, ...Array.from({ length: 6 }, (_, i) => line.slice(10 + 20 * i, 30 + 20 * i).trim())]
        : line.trim().split(/\s+/);
      if (cols.length !== 7 || !/^\d+$/.test(cols[0])) return;
      if (!cols.slice(1).every(x => NUM.test(x) || /^\*+$/.test(x))) return;
      mdStep(+cols[0]);
      for (const [i, k] of [[1, 'timeFs'], [2, 'kineticEnergy'], [3, 'temperature'], [4, 'energy'], [5, 'conservedEnergy'], [6, 'secondsPerStep']]) {
        if (NUM.test(cols[i])) mdDatum(k, number(cols[i]));
        else { s[k] = null; s.diagnostic = '.ener 数值溢出，请查看同一步的 CP2K 原始输出'; }
      }
    }
    function residual(kind, label, x, y, attributes) {
      if (!Number.isFinite(y)) return;
      if (s.residualKind !== kind) series.residual.length = 0;
      Object.assign(s, { residualKind: kind, residualLabel: label, residual: y });
      push('residual', x, y, attributes);
    }
    function read(raw) {
      const line = raw.trim();
      if (!line) return;
      if (s.status === 'idle') s.status = 'running';
      let m;
      if (/^#\s*Step\s+Nr\.?\s+Time\[fs\].*Temp\[K\].*Pot\./i.test(line)) {
        inEner = true;
        return;
      }
      if (inEner && /^\d/.test(line)) { enerRow(raw); return; }
      if (/\bPROGRAM ENDED AT\b/.test(line)) {
        if (s.status !== 'failed' && s.status !== 'stopped') s.status = 'completed';
        return;
      }
      if (/\brun terminated (?:by external request|- exceeded requested execution time)/i.test(line)) {
        if (s.status !== 'failed') s.status = 'stopped';
        s.diagnostic = line.slice(0, 300);
        return;
      }
      if (/\[\s*ABORT\s*\]|\bMPI_ABORT\b|\bSIGSEGV\b|\bSegmentation fault\b|^\*+\s*ERROR\b|^CP2K FAILED\b/i.test(line)) {
        s.status = 'failed'; s.error = line.slice(0, 300); return;
      }
      const warning = /^\*+\s*WARNING\b/i.test(line);
      if (warning) { s.warnings++; s.lastWarning = line.slice(0, 300); }
      if ((m = line.match(/\bSCF run\s+(converged|not\s+converged|did\s+not\s+converge)\b/i))) {
        s.scfConverged = /^converged$/i.test(m[1]); inScf = false; return;
      }
      if (warning) return;
      if (/^GLOBAL\|/i.test(line) && (m = line.match(/Run type\s+(\S+)/i))) {
        s.runType = m[1].toUpperCase();
        hasMD = s.runType === 'MD';
        if (s.runType === 'ENERGY' || s.runType === 'ENERGY_FORCE') s.energyLabel = 'FORCE_EVAL 总能量';
        return;
      }
      if (line.startsWith('MD_PAR|')) {
        hasMD = true; s.runType = 'MD';
        if (!explicitTotal && (m = line.match(/Number of time steps\s+(\d+)/i)) && +m[1] > 0) s.total = +m[1];
        return;
      }
      if (line.startsWith('MD|')) {
        inScf = false;
        if ((m = line.match(/^MD\|\s+Step number\s+(\d+)/i))) mdStep(+m[1]);
        else if ((m = line.match(mdValue))) {
          const key = mdFields[(m[1] + ' ' + m[2]).toLowerCase()];
          if (key) mdDatum(key, number(m[3]));
        }
        return;
      }
      if ((m = line.match(energyLine))) {
        inScf = false;
        if (!hasMD) {
          s.energy = number(m[1]); s.energyLabel = 'FORCE_EVAL 总能量';
          push('energy', ++lastEnergyOrder, s.energy);
        }
        return;
      }
      if (/^Step\s+Update method\s+Time\s+Convergence/i.test(line)) {
        inScf = true; s.scfIteration = null; s.scfCycleRows = 0; s.scfCycle++; s.scfConverged = null;
        s.scfConvergence = null; s.scfEnergy = null; s.residual = null; return;
      }
      if (/^\d+\s+[A-Za-z]/.test(line) && (m = line.match(ROW)) && (inScf || /Diag\.|OT\s|DIIS|Broy\./i.test(m[2]))) {
        // A tail may begin mid-cycle. Count actual records, not the printed iteration number.
        if (s.scfIteration !== null && +m[1] <= s.scfIteration) {
          s.scfCycleRows = 0; s.scfCycle++; s.scfConverged = null;
        }
        if(!s.scfCycle)s.scfCycle=1;
        s.scfIteration = +m[1]; s.scfCycleRows++;
        s.scfConvergence = number(m[4]); s.scfEnergy = number(m[5]);
        const location={cycle:s.scfCycle,iteration:s.scfIteration};
        push('scf', ++observedRows, s.scfConvergence, location);
        push('scfEnergy', observedRows, s.scfEnergy, location);
        push('scfSeconds', observedRows, number(m[3]), location);
        if(NUM.test(m[6]))push('scfDelta', observedRows, number(m[6]), location);
        residual('scf', 'SCF 收敛指标', observedRows, s.scfConvergence, location);
      }
    }
    function snapshot() {
      const progress = s.total ? Math.min(1, Math.max(0, s.completed / s.total)) : null;
      const etaSeconds = s.status === 'completed' ? 0
        : s.status === 'running' && s.total && s.secondsPerStep
          ? Math.max(0, s.total - s.completed) * s.secondsPerStep : null;
      const copy = {};
      for (const [k, a] of Object.entries(series)) copy[k] = a.map(point => ({ ...point }));
      return { ...s, progress, etaSeconds, series: copy };
    }
    const api = {
      feed(chunk) {
        if (chunk == null) return api;
        const lines = (pending + String(chunk)).split(/\r\n?|\n/);
        pending = lines.pop();
        if (pending.length > 1024 * 1024) {
          pending = pending.slice(-4096);
          s.diagnostic = '已跳过过长的无换行记录';
        }
        for (const line of lines) read(line);
        return api;
      },
      flush() { if (pending) { read(pending); pending = ''; } return api; },
      end(status) {
        api.flush();
        if (status === 'failed' || (s.status !== 'failed' && s.status !== 'stopped' &&
            (status === 'completed' || status === 'stopped'))) s.status = status;
        return snapshot();
      },
      snapshot
    };
    return api;
  }
  return { create };
});
