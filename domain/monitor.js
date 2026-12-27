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
  const optFields={'maximum step size':'maxDisplacement','rms step size':'rmsDisplacement',
    'maximum gradient':'maxForce','rms gradient':'rmsForce'};
  const optValue=new RegExp(String.raw`^OPT\|\s*(Convergence limit for )?(Maximum step size|RMS step size|Maximum gradient|RMS gradient)\s*(?:[=:]\s*)?(${N})$`, 'i');
  const optEnergy=new RegExp(String.raw`^OPT\|\s*Total energy \[(?:hartree|a\.u\.|Ha)\]\s*(${N})$`, 'i');
  const optTime=new RegExp(String.raw`^OPT\|\s*Used time \[s\]\s*(${N})$`,'i');
  const isOptimization=type=>['GEO_OPT','CELL_OPT','GEOMETRY_OPTIMIZATION','CELL_OPTIMIZATION'].includes(type);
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
    let geometryEvidence=null,segment=1,seenMD=false,seenOpt=false;
    const truncated=new Set();
    const series = {
      optEnergy:[], maxForce:[],rmsForce:[],maxDisplacement:[],rmsDisplacement:[],
      maxForceLimit:[],rmsForceLimit:[],maxDisplacementLimit:[],rmsDisplacementLimit:[],optSeconds:[],
      energy: [], temperature: [], kineticEnergy: [], totalEnergy: [], conservedEnergy: [], timeFs: [],
      energyDrift: [], pressure: [], cellVolume: [], scfEnergy: [], scfDelta: [], scfSeconds: [],
      residual: [], scf: [], secondsPerStep: []
    };
    const s = {
      status: 'idle', step: null, completed: 0, total: explicitTotal ? Math.floor(+opts.totalSteps) : null,
      startStep: explicitStart ? Math.floor(+opts.startStep) : null, progress: null,
      etaSeconds: null, secondsPerStep: null, timeFs: null, temperature: null, energy: null,
      energyLabel: '势能', energyUnit: 'Ha', residual: null, residualKind: null, residualLabel: 'SCF 收敛指标',
      optEnergy:null,maxForce:null,rmsForce:null,maxDisplacement:null,rmsDisplacement:null,
      maxForceLimit:null,rmsForceLimit:null,maxDisplacementLimit:null,rmsDisplacementLimit:null,optSeconds:null,
      runType: opts.runType||null, scfIteration: null, scfCycle: 0, scfCycleRows: 0, scfConverged: null, scfConvergence: null, scfEnergy: null,
      kineticEnergy:null,totalEnergy:null,conservedEnergy:null,energyDrift:null,pressure:null,cellVolume:null,
      warnings: 0, lastWarning: null,
      diagnostic: null, error: null
    };
    function push(key, x, y, attributes) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const a = series[key], prev = a[a.length - 1];
      const point = attributes ? { x, y, ...attributes } : { x, y };
      // Consumers of the source stream see every observation, before the graph's rolling cap.
      opts.onPoint?.(key,point,segment,s.runType);
      if (prev && prev.x === x) a[a.length - 1] = point;
      else a.push(point);
      if (a.length > cap){truncated.add(key);a.splice(0, Math.max(1, Math.floor(cap / 8)));}
    }
    function mdStep(x) {
      hasMD = true;
      if(seenMD&&x<=s.step)segment++;
      seenMD=true;
      {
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
          series.energy.length = 0;truncated.delete('energy');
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
      if (s.residualKind !== kind){series.residual.length=0;truncated.delete('residual');}
      Object.assign(s, { residualKind: kind, residualLabel: label, residual: y });
      push('residual', x, y, attributes);
    }
    function optimization(line){
      let m;
      if(/MAXIMUM NUMBER OF (?:CELL |GEOMETRY )?OPTIMIZATION STEPS REACHED/i.test(line))geometryEvidence='max_steps';
      else if(/(?:GEOMETRY|CELL) OPTIMIZATION COMPLETED/i.test(line))geometryEvidence='converged';
      else if((m=line.match(/^OPT\|\s*Step number\s+(\d+)\s*$/i))){
        if(seenOpt&&+m[1]<=s.step)segment++;
        seenOpt=true;geometryEvidence=null;
        s.step=+m[1];s.completed=s.step;
        for(const key of ['optEnergy','optSeconds',...Object.values(optFields)])s[key]=null;
      }else if((m=line.match(optValue))){
        const key=optFields[m[2].toLowerCase()]+(m[1]?'Limit':'');
        s[key]=number(m[3]);push(key,s.step,s[key]);
      }else if((m=line.match(optEnergy))){
        s.optEnergy=number(m[1]);push('optEnergy',s.step,s.optEnergy);
      }else if((m=line.match(optTime))){
        s.optSeconds=number(m[1]);push('optSeconds',s.step,s.optSeconds);
      }else return false;
      if(!s.runType)s.runType='GEO_OPT';
      inScf=false;
      return true;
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
      if((line.startsWith('OPT|')||line.includes('OPTIMIZATION'))&&optimization(line))return;
      if (/^GLOBAL\|.*Run type\s+/i.test(line))geometryEvidence=null;
      if (/\bPROGRAM ENDED AT\b/.test(line)) {
        if (s.status !== 'failed' && s.status !== 'stopped') s.status = 'completed';
        return;
      }
      if (/\brun terminated (?:by external request|- exceeded requested execution time)|\bSTOPPED on user request\b/i.test(line)) {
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
      const geometryStatus=isOptimization(s.runType)?
        (['failed','stopped'].includes(s.status)?s.status:geometryEvidence||(s.status==='running'?'running':'unknown')):null;
      return { ...s, geometryStatus, progress, etaSeconds, series: copy, ...(truncated.size?{truncatedSeries:[...truncated]}:{}) };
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
  function stream(options) {
    let log,energy,decoder,energyDecoder,tail,skipPartial,recent,initial;
    const text=(d,chunk)=>typeof chunk==='string'?chunk:d.decode(chunk,{stream:true});
    return ({block,extra,done,publish,detected})=>{
      if(!log||block.reset){
        log=create(options);decoder=new TextDecoder();tail='';recent=skipPartial=false;initial=true;
      }
      if(extra&&!extra.missing){
        if(!energy||extra.reset){energy=create({...options,format:'ener'});energyDecoder=new TextDecoder();}
        if(extra.chunk?.length)energy.feed(text(energyDecoder,extra.chunk));
      }
      let seek;
      if(block.chunk?.length){
        let chunk=text(decoder,block.chunk);
        if(skipPartial){
          const i=chunk.indexOf('\n');skipPartial=i<0;chunk=skipPartial?'':chunk.slice(i+1);
        }
        log.feed(chunk);tail=(tail+chunk).slice(-75000);
        if(initial&&detected&&!recent&&block.size>32*1024**2&&block.size-block.offset>5*1024**2){
          const header=log.snapshot();
          if(header.startStep!=null){
            recent=skipPartial=true;tail='';decoder=new TextDecoder();
            log=create({...options,startStep:header.startStep,totalSteps:header.total});
            seek=block.size-4*1024**2;
          }
        }
      }
      if(!block.missing&&block.offset>=block.size)initial=false;
      if(!publish)return {seek};
      if(done){
        const end=decoder.decode();if(end){log.feed(end);tail=(tail+end).slice(-75000);}
        if(energy)energy.feed(energyDecoder.decode()).flush();
      }
      return {seek,recent,tail,snap:done?log.end(done):log.snapshot(),energy:energy?.snapshot()};
    };
  }
  // Only the plain x/y columns are packed. SCF rows also carry cycle and iteration.
  function pack(snap){
    const series={...snap.series};
    for(const [key,a] of Object.entries(series)){
      if(a.length<256||key==='residual'||key.startsWith('scf'))continue;
      const data=new Float64Array(2*a.length);
      for(let i=0;i<a.length;i++){data[2*i]=a[i].x;data[2*i+1]=a[i].y;}
      series[key]=data;
    }
    return {...snap,series};
  }
  function unpack(snap){
    for(const [key,data] of Object.entries(snap.series||{})){
      if(!ArrayBuffer.isView(data))continue;
      const rows=new Array(data.length/2);
      for(let i=0;i<rows.length;i++)rows[i]={x:data[2*i],y:data[2*i+1]};
      snap.series[key]=rows;
    }
    return snap;
  }
  return {create,stream,pack,unpack};
});
