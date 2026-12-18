/* CP2K input editor. Keeps unedited lines, repeated sections, case and comments.
 * The renderer never invokes CP2K or any command in the supplied input.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CPInputs = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const groups = ['任务', '电子结构', '基组与赝势', '动力学'];
  const choices = {
    basis: ['DZVP-MOLOPT-GTH', 'DZVP-MOLOPT-SR-GTH', 'TZVP-MOLOPT-GTH', 'TZV2P-MOLOPT-GTH', 'SZV-MOLOPT-GTH', 'SZV-MOLOPT-SR-GTH'],
    potential: ['GTH-PBE', 'GTH-BLYP', 'GTH-PADE', 'GTH-LDA'],
    mixing: ['BROYDEN_MIXING', 'PULAY_MIXING', 'NEW_PULAY_MIXING', 'KERKER_MIXING', 'DIRECT_P_MIXING',
      'MODIFIED_BROYDEN_MIXING', 'MULTISECANT_MIXING', 'NONE']
  };
  const diag = c => c.solver === 'DIAGONALIZATION';
  const md = c => c.runType === 'MD';
  const field = (g, key, label, type, spec = {}) => ({ group: groups[g], key, label, type, ...spec });
  const select = (g, k, label, options, when, hint) => field(g, k, label, 'select', {options, when, hint});
  const num = (g, k, label, min, step, when, hint, max) => field(g, k, label, 'number', {min, step, when, hint, max});
  const flag = (g, k, label, when, hint) => field(g, k, label, 'checkbox', {when, hint});
  const path = (g, k, label, when, hint) => field(g, k, label, 'text', {when, hint});
  const optimizing = c => ['GEO_OPT','CELL_OPT'].includes(c.runType);
   const cellOpt = c => c.runType === 'CELL_OPT';
   const optKeys = {optMethod:'OPTIMIZER',optSteps:'MAX_ITER',optForce:'MAX_FORCE',optRmsForce:'RMS_FORCE',optDr:'MAX_DR',optRmsDr:'RMS_DR',
     optConstraint:'CONSTRAINT',optAngles:'KEEP_ANGLES',optSymmetry:'KEEP_SYMMETRY',optPressure:'PRESSURE_TOLERANCE'};
   const fields = [
     select(3,'optMethod','优化方法',['BFGS','LBFGS','CG'],optimizing),
     num(3,'optSteps','最大优化步数',1,1,optimizing),
     num(3,'optForce','最大力 / Ha·bohr⁻¹',0,'any',optimizing),
     num(3,'optRmsForce','均方根力 / Ha·bohr⁻¹',0,'any',optimizing),
     num(3,'optDr','最大位移 / bohr',0,'any',optimizing),
     num(3,'optRmsDr','均方根位移 / bohr',0,'any',optimizing),
     num(3,'optStride','轨迹间隔 / 步',0,1,optimizing,'设为 0 可关闭当前优化层级的轨迹输出。'),
     select(3,'optConstraint','固定晶胞方向',['NONE','X','Y','Z','XY','XZ','YZ'],cellOpt),
     num(3,'optPressure','压力容差 / bar',0,'any',cellOpt),
     flag(3,'optAngles','保持晶胞夹角',cellOpt),
     flag(3,'optSymmetry','保持晶胞对称性',cellOpt),
    path(0, 'project', '项目名称'),
    select(0, 'runType', '计算类型', ['MD', 'ENERGY', 'ENERGY_FORCE', 'GEO_OPT', 'CELL_OPT', 'VIBRATIONAL_ANALYSIS',
      'BAND', 'BSSE', 'LR', 'MC', 'PINT', 'RT_PROPAGATION', 'EHRENFEST_DYN', 'TAMC', 'TMC', 'DRIVER', 'NEGF', 'MIMIC', 'DEBUG', 'NONE'],
      null, '切换任务时保留原文中的其他计算段。专用参数请在完整参数树中设置。'),
    select(0, 'printLevel', '输出级别', ['LOW', 'MEDIUM', 'HIGH', 'DEBUG', 'SILENT']),
    num(0, 'charge', '体系净电荷 / e', undefined, 1),
    flag(0, 'uks', '自旋极化 UKS'),
    num(0, 'multiplicity', '自旋多重度', 0, 1, c => c.uks, '0 表示由 CP2K 按电子数决定。'),
    select(0, 'xc', '交换关联泛函', ['PBE', 'BLYP', 'PADE', 'BP'], c => c.xc !== 'CUSTOM',
      '复杂泛函组合请在输入文件中编辑。'),
    num(0, 'cutoff', '平面波截断 / Ry', 0, 'any'),
    num(0, 'relCutoff', '相对截断 / Ry', 0, 'any'),
    num(0, 'nGrids', '多重网格层数 NGRIDS', 1, 1),
    num(0, 'epsDefault', 'QS 精度 EPS_DEFAULT', 0, 'any'),
    flag(0, 'dispersion', 'DFT-D3 色散校正', c => c.editableD3, '使用 PAIR_POTENTIAL。需提供 dftd3.dat。'),
    select(0, 'd3Type', '色散模型', ['DFTD3','DFTD3(BJ)'], c => c.dispersion),
    path(0, 'd3File', '色散参数文件', c => c.dispersion),
    path(0, 'd3Functional', 'D3 参考泛函', c => c.dispersion, '留空时沿用所选的简单交换关联泛函。'),
    select(1, 'solver', 'SCF 迭代方式', ['DIAGONALIZATION', 'OT']),
    num(1, 'epsScf', '收敛精度 EPS_SCF', 0, 'any'),
    num(1, 'maxScf', '最大 SCF 迭代数', 1, 1),
    select(1, 'guess', '初始波函数', ['ATOMIC', 'RESTART', 'HISTORY_RESTART', 'CORE', 'RANDOM', 'MOPAC', 'EHT', 'SPARSE', 'NONE']),
    path(1, 'wfn', '重启波函数文件', c => ['RESTART', 'HISTORY_RESTART'].includes(c.guess), '留空时由 CP2K 按项目名查找 WFN。'),
    select(1, 'algorithm', '对角化算法', ['STANDARD', 'DAVIDSON', 'LANCZOS', 'OT', 'FILTER_MATRIX'], diag),
    select(1, 'mixing', '密度混合方法', choices.mixing, diag),
    num(1, 'alpha', '混合系数 α', 0, 'any', diag),
    num(1, 'nBuffer', '混合历史长度', 1, 1, diag),
    num(1, 'addedMos', '附加轨道数', -1, 1, diag, '−1 表示使用全部轨道。'),
    flag(1, 'smear', '轨道占据展宽', diag),
    select(1, 'smearMethod', '展宽方式', ['FERMI_DIRAC', 'GAUSSIAN', 'METHFESSEL_PAXTON', 'MARZARI_VANDERBILT'], c => diag(c) && c.smear),
    num(1, 'electronicTemp', '电子温度 / K', 0, 'any', c => diag(c) && c.smear && c.smearMethod === 'FERMI_DIRAC'),
    num(1, 'sigma', '展宽 σ / eV', 0, 'any', c => diag(c) && c.smear && /^(GAUSSIAN|METHFESSEL_PAXTON|MARZARI_VANDERBILT)$/.test(c.smearMethod)),
    select(1, 'minimizer', 'OT 最小化器', ['DIIS', 'CG', 'BROYDEN', 'SD'], c => !diag(c)),
    select(1, 'preconditioner', 'OT 预条件器', ['FULL_SINGLE_INVERSE', 'FULL_ALL', 'FULL_KINETIC', 'FULL_SINGLE', 'FULL_S_INVERSE', 'NONE'], c => !diag(c)),
    select(1, 'lineSearch', 'OT 线搜索', ['2PNT', '3PNT', 'GOLD', 'ADAPT', 'NONE'], c => !diag(c)),
    path(2, 'basisFile', '基组文件'),
    path(2, 'potentialFile', '赝势文件'),
    select(2, 'basis', '统一基组', choices.basis, null, '更改时应用于所有 KIND。保留各元素设置时请勿更改。'),
    select(2, 'potential', '统一赝势', choices.potential, null, '更改时应用于所有 KIND。显式价电子数请逐类设置。'),
    select(3, 'ensemble', '系综', ['NVE', 'NVT', 'LANGEVIN'], md),
    num(3, 'steps', '本段 MD 步数', 1, 1, md),
    num(3, 'timestep', '时间步长 / fs', 0, 'any', md),
    num(3, 'temperature', '离子温度 / K', 0, 'any', md),
  ];

  // CP2K v2026.2, tests/QS/regtest-ot-1/H2O.inp (GPL-2.0-or-later).
  // https://github.com/cp2k/cp2k/blob/v2026.2/tests/QS/regtest-ot-1/H2O.inp
  const template = `&GLOBAL
  PRINT_LEVEL LOW
  PROJECT H2O_OT
  RUN_TYPE MD
&END GLOBAL

&MOTION
  &MD
    ENSEMBLE NVE
    STEPS 5
    TEMPERATURE 300.0
    TIMESTEP 0.1
  &END MD
&END MOTION

&FORCE_EVAL
  METHOD Quickstep
  &DFT
    BASIS_SET_FILE_NAME BASIS_SET
    POTENTIAL_FILE_NAME POTENTIAL
    &MGRID
      CUTOFF 200
    &END MGRID
    &QS
      EPS_DEFAULT 1.0E-8
    &END QS
    &SCF
      EPS_SCF 1.0E-7
      SCF_GUESS ATOMIC
    &END SCF
    &XC
      &XC_FUNCTIONAL Pade
      &END XC_FUNCTIONAL
    &END XC
  &END DFT
  &SUBSYS
    &CELL
      ABC 4.0 4.0 4.0
    &END CELL
    &COORD
      O   0.000000    0.000000   -0.065587
      H   0.000000   -0.757136    0.520545
      H   0.000000    0.757136    0.520545
    &END COORD
    &KIND H
      BASIS_SET DZVP-GTH-PADE
      POTENTIAL GTH-PADE-q1
    &END KIND
    &KIND O
      BASIS_SET DZVP-GTH-PADE
      POTENTIAL GTH-PADE-q6
    &END KIND
  &END SUBSYS
&END FORCE_EVAL
`;

  // The structure builder replaces SUBSYS with the user's geometry and kinds.
  const structureTemplate = `&GLOBAL
  PROJECT structure
  RUN_TYPE MD
  PRINT_LEVEL MEDIUM
&END GLOBAL
&FORCE_EVAL
  METHOD QUICKSTEP
  &DFT
    BASIS_SET_FILE_NAME BASIS_MOLOPT
    POTENTIAL_FILE_NAME GTH_POTENTIALS
    CHARGE 0
    &QS
      METHOD GPW
    &END QS
    &MGRID
      CUTOFF 400
      REL_CUTOFF 50
    &END MGRID
    &SCF
      SCF_GUESS ATOMIC
      EPS_SCF 1.0E-6
      MAX_SCF 100
      ADDED_MOS -1
      &DIAGONALIZATION
        ALGORITHM STANDARD
      &END DIAGONALIZATION
      &SMEAR
        METHOD FERMI_DIRAC
        ELECTRONIC_TEMPERATURE 300
      &END SMEAR
      &MIXING
        METHOD BROYDEN_MIXING
        ALPHA 0.1
        NBUFFER 8
      &END MIXING
    &END SCF
    &XC
      &XC_FUNCTIONAL PBE
      &END XC_FUNCTIONAL
    &END XC
  &END DFT
  &SUBSYS
  &END SUBSYS
&END FORCE_EVAL
&MOTION
  &MD
    ENSEMBLE NVE
    STEPS 100
    TIMESTEP 0.5
    TEMPERATURE 300
  &END MD
  &PRINT
    &TRAJECTORY ON
      FORMAT XYZ
      &EACH
        MD 1
      &END EACH
    &END TRAJECTORY
    &VELOCITIES ON
      &EACH
        MD 1
      &END EACH
    &END VELOCITIES
    &FORCES ON
      &EACH
        MD 1
      &END EACH
    &END FORCES
    &RESTART ON
      ADD_LAST NUMERIC
      BACKUP_COPIES 2
      &EACH
        MD 10
      &END EACH
    &END RESTART
  &END PRINT
&END MOTION
`;

  const upper = s => String(s).toUpperCase();
  const bare = s => String(s ?? '').trim().replace(/^(?:"(.*)"|'(.*)')$/, (_, a, b) => a ?? b);
  const quoted = s => /[\s#!]/.test(s) ? '"' + s + '"' : s;
  const truthy = s => !/^(?:\.?F(?:ALSE)?\.?|OFF|NO|0)$/i.test(bare(s));
  const section = (node, key) => node?.items?.find(x => x.name === key);
  const sections = (node, key) => node?.items?.filter(x => x.name === key) || [];
  const enabled = node => !!node && truthy(node.param);
  const item = (node, key) => node?.items?.find(x => x.key && key.split('|').includes(x.key));
  const get = (node, key, fallback = '') => bare(item(node, key)?.value ?? fallback);
  const yes = (node, key) => !!item(node, key) && truthy(get(node, key));
  const multivalue = '按 KIND 保留';
  // Use the same conversion constants as this tree's src/common/physcon.F.
  const hartreeEV = 2 * 10973731.568527 * 6.62606896e-34 * 299792458 / 1.602176487e-19;
  const ratio = {
    energyEV: { '':hartreeEV, HARTREE:hartreeEV, HA:hartreeEV, AU_E:hartreeEV, RY:hartreeEV/2, EV:1 },
    cutoff: { '':1, RY:1, RYDBERG:1, HARTREE:2, HA:2, AU_E:2, EV:2/hartreeEV },
    timestep: { '':1, FS:1, PS:1000, AU_T:0.024188843265047843 },
    temperature: { '':1, K:1, KELVIN:1 },
  };
  function number(node, key, fallback, unit) {
    const value = get(node, key);
    if (!value) return fallback;
    const m = value.match(/^(?:\[([^\]]+)\]\s*)?([-+.\dEeDd]+)$/);
    if (!m) return '';
    const u = upper(m[1] || '');
    const factor = unit ? ratio[unit][u] : u ? undefined : 1;
    const n = Number(m[2].replace(/[dD]/, 'E')) * factor;
    return Number.isFinite(n) ? n : '';
  }
  function splitComment(s) {
    let quote = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (quote) { if (ch === quote) quote = ''; }
      else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '!' || ch === '#') return [s.slice(0, i).trimEnd(), s.slice(i)];
    }
    return [s, ''];
  }
  function read(text) {
    const root = {name:'', items:[], indent:'', issues:[], eol:text.includes('\r\n') ? '\r\n' : '\n'};
    const stack = [root];
    for (const [index, line] of text.split(/\r?\n/).entries()) {
      const parent = stack[stack.length-1];
      const [body, comment] = splitComment(line);
      const m = body.match(/^(\s*)(&?)([A-Za-z_][\w-]*)(?:\s+(.*))?$/);
      if (!m) { parent.items.push({line}); continue; }
      const [,indent,amp,word,rest=''] = m;
      const key = upper(word);
      const value = rest.trim();
      if (amp && key === 'END') {
        if (parent === root || (value && upper(value) !== parent.name)) {
          root.issues.push('第 ' + (index+1) + ' 行的 &END 与起始段不匹配。');
        }
        if (parent !== root) { parent.end = line; stack.pop(); }
        else parent.items.push({line});
      } else if (amp) {
        const node = {name:key, indent, param:value, line, comment, items:[]};
        parent.items.push(node);
        stack.push(node);
      } else parent.items.push({key, value, line, indent, word, comment});
    }
    if (stack.length > 1) root.issues.push('&' + stack[stack.length-1].name + ' 缺少 &END。');
    return root;
  }
  function print(node) {
    const result = [];
    function visit(block) {
      if (block.name) result.push(block.line);
      for (const child of block.items) {
        if (child.name) visit(child);
        else result.push(child.line);
      }
      if (block.end != null) result.push(block.end);
    }
    visit(node);
    return result.join(node.eol);
  }
  function add(node, child) {
    if (node.name || node.items.at(-1)?.line !== '') node.items.push(child);
    else node.items.splice(-1, 0, child);
  }
  function ensure(parent, key, param = '') {
    let child = section(parent, key);
    if (!child) {
      const indent = parent.name ? parent.indent + '  ' : '';
      child = {name:key, indent, items:[], param, line:indent + '&' + key + (param?' '+param:''), end:indent+'&END '+key};
      add(parent, child);
    }
    return child;
  }
  function setParam(block, value) {
    block.param = value;
    block.line = block.indent + '&' + block.name + (value ? ' ' + value : '') + (block.comment ? '  '+block.comment : '');
  }
  function set(node, key, value) {
    const existing = item(node, key);
    if (value === '' || value == null) {
      if (existing) node.items.splice(node.items.indexOf(existing), 1);
      return;
    }
    const child = existing || {key:key.split('|')[0], indent:node.indent+'  '};
    child.value = typeof value === 'boolean' ? (value?'TRUE':'FALSE') : String(value);
    child.line = child.indent + (child.word || child.key) + ' ' + child.value + (child.comment ? '  '+child.comment : '');
    if (!existing) add(node, child);
  }
  function toggle(parent, key, on) {
    const block = section(parent, key);
    if (block && enabled(block) !== !!on) setParam(block, on?'ON':'OFF');
    return on ? ensure(parent, key) : block;
  }
  function refs(root) {
    const global = section(root, 'GLOBAL'), fe = section(root, 'FORCE_EVAL'), motion = section(root, 'MOTION');
    const dft = section(fe, 'DFT'), subsys = section(fe, 'SUBSYS'), scf = section(dft, 'SCF');
    const vdw = section(section(dft,'XC'),'VDW_POTENTIAL');
    return {
      global, fe, dft, subsys, scf, motion, md:section(motion, 'MD'), qs:section(dft,'QS'),
      xc:section(section(dft,'XC'),'XC_FUNCTIONAL'), grid:section(dft,'MGRID'),
      diag:section(scf,'DIAGONALIZATION'), ot:section(scf,'OT'), mix:section(scf,'MIXING'),
      smear:section(scf,'SMEAR'),
      kinds:sections(subsys, 'KIND'), vdw, pair:section(vdw,'PAIR_POTENTIAL')
    };
  }
  function kindInfo(node) {
    const name = bare(node.param);
    return {name, element:get(node, 'ELEMENT', name), basis:get(node, 'BASIS_SET'), potential:get(node, 'POTENTIAL')};
  }
  const kinds = text => refs(read(String(text))).kinds.map(kindInfo);
  function unique(nodes, key) {
    const vals = [...new Set(nodes.map(k => get(k, key)))];
    return vals.length > 1 ? multivalue : vals[0] || '';
  }


  // Use canonical names in the form, keeping the source spelling until changed.
  const runAliases = new Map(Object.entries({
    WFN_OPT:'ENERGY', WAVEFUNCTION_OPTIMIZATION:'ENERGY', MOLECULAR_DYNAMICS:'MD',
    GEOMETRY_OPTIMIZATION:'GEO_OPT', MONTECARLO:'MC', LINEAR_RESPONSE:'LR',
    NORMAL_MODES:'VIBRATIONAL_ANALYSIS', RTP:'RT_PROPAGATION'
  }));
  function configFrom(r) {
    const {global:g, dft, scf:s, md:m} = r;
    const shortcut = upper(r.xc?.param || '');
    const runType = upper(get(g,'RUN_TYPE','ENERGY_FORCE'));
    const optName=runType==='CELL_OPT'?'CELL_OPT':'GEO_OPT',opt=section(r.motion,optName);
     const traj=section(section(r.motion,'PRINT'),'TRAJECTORY');
     const vdwType = upper(get(r.vdw, 'POTENTIAL_TYPE|DISPERSION_FUNCTIONAL', 'NONE'));
    const d3Type = upper(get(r.pair,'TYPE',r.pair?'DFTD3(BJ)':'DFTD3'));
    const editableD3 = ['PAIR_POTENTIAL','NONE'].includes(vdwType) &&
      sections(r.vdw,'PAIR_POTENTIAL').length <= 1 && ['DFTD3','DFTD3(BJ)'].includes(d3Type);
    return {
      hasDFT:!!dft,
      project:get(g, 'PROJECT_NAME|PROJECT', 'CP2K'), runType:runAliases.get(runType)||runType,
      optMethod:upper(get(opt,'OPTIMIZER','BFGS')),optSteps:number(opt,'MAX_ITER',200),
       optForce:number(opt,'MAX_FORCE',0.00045),optRmsForce:number(opt,'RMS_FORCE',0.0003),
       optDr:number(opt,'MAX_DR',0.003),optRmsDr:number(opt,'RMS_DR',0.0015),
       optConstraint:upper(get(opt,'CONSTRAINT','NONE')),optAngles:yes(opt,'KEEP_ANGLES'),optSymmetry:yes(opt,'KEEP_SYMMETRY'),
       optPressure:number(opt,'PRESSURE_TOLERANCE',100),optStride:traj&&!enabled(traj)?0:number(section(traj,'EACH'),optName,1),
       printLevel:upper(get(g, 'PRINT_LEVEL', 'MEDIUM')), charge:number(dft, 'CHARGE', 0),
      uks:yes(dft,'UKS|LSD|SPIN_POLARIZED|UNRESTRICTED_KOHN_SHAM'), multiplicity:number(dft,'MULTIPLICITY|MULTIP',0),
      editableD3, d3Type, dispersion:editableD3 && vdwType === 'PAIR_POTENTIAL',
      d3File:get(r.pair,'PARAMETER_FILE_NAME','dftd3.dat'), d3Functional:get(r.pair,'REFERENCE_FUNCTIONAL'),
      xc:r.xc?.items.some(i => i.name) || !shortcut || shortcut === 'NO_SHORTCUT' ? 'CUSTOM' : shortcut,
      cutoff:number(r.grid, 'CUTOFF', 280, 'cutoff'), relCutoff:number(r.grid, 'REL_CUTOFF|RELATIVE_CUTOFF', 40, 'cutoff'),
      nGrids:number(r.grid,'NGRIDS',4), epsDefault:number(r.qs,'EPS_DEFAULT',1e-10),
      basisFile:get(dft,'BASIS_SET_FILE_NAME'), potentialFile:get(dft,'POTENTIAL_FILE_NAME'),
      basis:unique(r.kinds, 'BASIS_SET'), potential:unique(r.kinds,'POTENTIAL'), kindSettings:'{}',
      solver:enabled(r.ot)?'OT':'DIAGONALIZATION', maxScf:number(s,'MAX_SCF',50), epsScf:number(s,'EPS_SCF',1e-5),
      guess:upper(get(s,'SCF_GUESS','ATOMIC')), wfn:get(dft,'WFN_RESTART_FILE_NAME'),
      algorithm:upper(get(r.diag,'ALGORITHM','STANDARD')),
      mixing:upper(get(r.mix,'METHOD','DIRECT_P_MIXING')), alpha:number(r.mix,'ALPHA',0.4), nBuffer:number(r.mix,'NBUFFER|NPULAY|NBROYDEN|NMULTISECANT',4),
      smear:enabled(r.smear), electronicTemp:number(r.smear,'ELECTRONIC_TEMPERATURE|ELEC_TEMP|TELEC',300,'temperature'),
      smearMethod:upper(get(r.smear,'METHOD', r.smear?'GAUSSIAN':'FERMI_DIRAC')),
      sigma:number(r.smear,'SIGMA',0.002*hartreeEV,'energyEV'),
      addedMos:number(s,'ADDED_MOS',0), minimizer:upper(get(r.ot,'MINIMIZER','CG')),
      preconditioner:upper(get(r.ot,'PRECONDITIONER','FULL_KINETIC')), lineSearch:upper(get(r.ot,'LINESEARCH','2PNT')),
      ensemble:upper(get(m,'ENSEMBLE','NVE')), steps:number(m,'STEPS',m?3:100), timestep:number(m,'TIMESTEP',0.5,'timestep'),
      temperature:number(m,'TEMPERATURE',300,'temperature'), stepStart:number(m,'STEP_START_VAL',0),
    };
  }
  const parse = text => configFrom(refs(read(String(text))));
  const defaults = () => parse(template);


  function render(config = {}, originalText) {
    const source = originalText == null ? template : String(originalText);
    if (!source.trim()) return {text:source,env:{},warnings:[],errors:['请填写 CP2K 输入文本。']};
    const tree = read(source), r = refs(tree), old = configFrom(r);
    const c = {...old, ...config}, env = {}, warnings = [], errors = [...tree.issues];
    const diff = key => String(c[key]) !== String(old[key]);
    const changed = (...keys) => keys.some(diff);
    const put = (node, key, name, force = false, value = c[key]) => {
      if (force || diff(key)) set(node, name, value);
    };
    const putFile = (node, key, name, force = false) => put(node,key,name,force,quoted(c[key] || ''));
    const result = () => ({text:print(tree), env, warnings, errors});
    if (errors.length) return {text:source, env, warnings, errors};
    for (const f of fields) {
      if (f.when && !f.when(c)) continue;
      const value = c[f.key];
      if (f.type === 'number') {
        if (value === '' && !diff(f.key)) {
          warnings.push(f.label + ' 含单位、变量或多个值，请在原文中编辑。');
          continue;
        }
        if (value == null || String(value).trim() === '' || !Number.isFinite(+value) ||
            (f.step === 1 && !Number.isInteger(+value)) || +value < f.min || +value > f.max)
          errors.push(f.label + ' 超出范围或格式有误。');
      } else if (diff(f.key) && /[\r\n\0"]/.test(String(value))) errors.push(f.label + ' 含无效字符。');
    }
    if (String(c.project).trim() === '') errors.push('请填写项目名称。');
    if (['cutoff','relCutoff'].some(k=>diff(k) && +c[k] <= 0)) errors.push('CUTOFF 和 REL_CUTOFF 必须大于 0。');
    if (c.epsDefault !== '' && +c.epsDefault <= 0) errors.push('EPS_DEFAULT 必须大于 0。');
    if (c.epsScf !== '' && +c.epsScf <= 0) errors.push('EPS_SCF 必须大于 0。');
    if (md(c) && c.timestep !== '' && +c.timestep <= 0) errors.push('MD 时间步长必须大于 0。');
    if (sections(tree, 'FORCE_EVAL').length > 1) warnings.push('参数面板编辑首个 FORCE_EVAL，其余计算段请在原文中编辑。');
    if (/^\s*@(INCLUDE|IF|SET)\b/im.test(source)) warnings.push('预处理指令按原文保留，面板只读取当前文件中的字面值。');
    if (changed('project','runType','printLevel')) {
      const g = ensure(tree,'GLOBAL');
      putFile(g,'project','PROJECT_NAME|PROJECT');
      put(g,'runType','RUN_TYPE');
      put(g,'printLevel','PRINT_LEVEL');
    }
    if(optimizing(c)){
       for(const [key,keyword] of Object.entries(optKeys)){
         if(!diff(key)||!fields.find(f=>f.key===key).when(c))continue;
         set(ensure(ensure(tree,'MOTION'),c.runType),keyword,typeof c[key]==='boolean'?(c[key]?'T':'F'):c[key]);
       }
       if(diff('optStride')){
         const print=ensure(ensure(tree,'MOTION'),'PRINT'),tr=ensure(print,'TRAJECTORY','ON');
         if(+c.optStride>0&&!enabled(tr))setParam(tr,'ON');
         set(ensure(tr,'EACH'),c.runType,c.optStride);
       }
     }
     if (md(c) && changed('steps','timestep','ensemble','temperature','runType')) {
      const block = ensure(ensure(tree,'MOTION'),'MD');
      for (const key of ['steps','timestep','ensemble','temperature']) put(block,key,upper(key),!r.md);
      if (c.ensemble === 'NVT' && !section(block,'THERMOSTAT')) {
        const t = ensure(block,'THERMOSTAT');
        set(t,'TYPE','CSVR');
        set(ensure(t,'CSVR'),'TIMECON',100);
        warnings.push('新建 NVT 使用 CSVR 热浴，时间常数 100 fs。');
      }
      if (c.ensemble === 'LANGEVIN' && !section(block,'LANGEVIN')) {
        set(ensure(block,'LANGEVIN'),'GAMMA',0.01);
        warnings.push('新建 Langevin 使用 GAMMA 0.01 fs⁻¹。');
      }
    }
    if (!r.dft) return result();
    const d = r.dft;
    put(d,'charge','CHARGE');
    put(d,'uks','UKS|LSD|SPIN_POLARIZED|UNRESTRICTED_KOHN_SHAM');
    if (c.uks) put(d,'multiplicity','MULTIPLICITY|MULTIP',false,Number(c.multiplicity) || '');
    else if (old.uks && old.multiplicity > 1) warnings.push('关闭 UKS 后原多重度仍保留，请核对电子数和 MULTIPLICITY。');
    putFile(d,'basisFile','BASIS_SET_FILE_NAME');
    putFile(d,'potentialFile','POTENTIAL_FILE_NAME');
    if (['RESTART', 'HISTORY_RESTART'].includes(c.guess)) putFile(d,'wfn','WFN_RESTART_FILE_NAME');
    if (diff('epsDefault')) put(ensure(d,'QS'),'epsDefault','EPS_DEFAULT');
    if (changed('cutoff','relCutoff','nGrids')) {
      const grid = ensure(d,'MGRID');
      put(grid,'cutoff','CUTOFF');
      put(grid,'nGrids','NGRIDS');
      put(grid,'relCutoff','REL_CUTOFF|RELATIVE_CUTOFF');
    }
    if (diff('xc') && c.xc !== 'CUSTOM') {
      if (old.xc === 'CUSTOM' && r.xc) errors.push('原文件含自定义泛函组合，请直接编辑 XC_FUNCTIONAL。');
      else setParam(ensure(ensure(d,'XC'),'XC_FUNCTIONAL'),c.xc);
    }
    if (c.editableD3 && (diff('dispersion') || (c.dispersion && changed('d3Type','d3File','d3Functional','xc')))) {
      const vdw = ensure(ensure(d,'XC'),'VDW_POTENTIAL');
      set(vdw,'POTENTIAL_TYPE|DISPERSION_FUNCTIONAL',c.dispersion?'PAIR_POTENTIAL':'NONE');
      if (c.dispersion) {
        const pair = ensure(vdw,'PAIR_POTENTIAL');
        put(pair,'d3Type','TYPE',diff('dispersion'));
        putFile(pair,'d3File','PARAMETER_FILE_NAME',diff('dispersion'));
        const functional = c.d3Functional || (c.xc === 'CUSTOM' ? '' : c.xc);
        if (!functional) errors.push('请填写 D3 参考泛函。');
        else if (diff('dispersion') || diff('d3Functional') || (diff('xc') && !c.d3Functional)) set(pair,'REFERENCE_FUNCTIONAL',quoted(functional));
        if (diff('xc') && c.d3Functional && upper(c.d3Functional) !== c.xc) warnings.push('D3 参考泛函与所选泛函不同，请核对。');
      }
    }
    if (changed('basis','potential','kindSettings')) {
      if (!r.kinds.length) errors.push('未找到可编辑的 KIND，请在原始输入中配置基组和赝势。');
      let overrides;
      try {
        overrides = typeof c.kindSettings === 'string' ? JSON.parse(c.kindSettings) : c.kindSettings;
        if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw Error();
      } catch { errors.push('逐 KIND 配置须为键值对象。'); overrides = {}; }
      for (const k of r.kinds) {
        const name = bare(k.param);
        const special = Object.hasOwn(overrides, name) ? overrides[name] : {};
        for (const [key, name2] of [['basis','BASIS_SET'],['potential','POTENTIAL']]) {
          const val = special?.[key] ?? (diff(key) ? c[key] : null);
          if (val == null || val === multivalue || get(k,name2) === val) continue;
          if (typeof val !== 'string' || !val.trim() || /[\r\n\0"# !]/.test(val)) {
            errors.push(name + ' 的 ' + name2 + ' 需填写单个有效名称。');
          } else if (k.items.filter(i => i.key === name2).length > 1 || /\s/.test(get(k,name2))) {
            errors.push(name + ' 含多个基组或标签，请在原文中编辑。');
          } else set(k,name2,val);
        }
      }
      warnings.push('请核对数据文件中各元素的基组、赝势及价电子数，尤其是带 -q 标记的条目。');
    }
    const scfChanges = changed('maxScf','epsScf','guess','solver','algorithm','addedMos','mixing','nBuffer','alpha',
      'smear','smearMethod','electronicTemp','sigma','minimizer','preconditioner','lineSearch');
    if (!r.scf && !scfChanges) return result();
    const s = ensure(d,'SCF'), switched = diff('solver');
    put(s,'epsScf','EPS_SCF');
    put(s,'maxScf','MAX_SCF');
    put(s,'guess','SCF_GUESS');
    if (switched) {
      toggle(s,'OT',!diag(c));
      toggle(s,'DIAGONALIZATION',diag(c));
      toggle(s,'SMEAR',diag(c) && c.smear);
      toggle(s,'MIXING',diag(c));
      if (!diag(c)) set(s,'ADDED_MOS','');
    }
    if (diag(c)) {
      put(s,'addedMos','ADDED_MOS',switched);
      if (switched || diff('algorithm')) put(ensure(s,'DIAGONALIZATION'),'algorithm','ALGORITHM',true);
      if (switched || changed('mixing','alpha','nBuffer')) {
        const mix = toggle(s,'MIXING',true);
        for (const [key,name] of [['mixing','METHOD'],['alpha','ALPHA'],['nBuffer','NBUFFER|NPULAY|NBROYDEN|NMULTISECANT']])
          put(mix,key,name,switched || !r.mix);
      }
      if (switched || changed('smear','smearMethod','electronicTemp','sigma')) {
        const smear = toggle(s,'SMEAR',c.smear);
        if (c.smear) {
          if (changed('smear','smearMethod') || switched) set(smear,'METHOD',c.smearMethod);
          if (c.smearMethod === 'FERMI_DIRAC') put(smear,'electronicTemp','ELECTRONIC_TEMPERATURE|ELEC_TEMP|TELEC',true);
          else if (!['LIST','ENERGY_WINDOW'].includes(c.smearMethod)) set(smear,'SIGMA','[eV] '+c.sigma);
        }
      }
    } else if (switched || changed('minimizer','preconditioner','lineSearch')) {
      const ot = ensure(s,'OT');
      put(ot,'minimizer','MINIMIZER',switched);
      put(ot,'preconditioner','PRECONDITIONER',switched);
      put(ot,'lineSearch','LINESEARCH');
    }

    if (['RESTART','HISTORY_RESTART'].includes(c.guess) && c.wfn) warnings.push('重启波函数使用 ' + c.wfn + '。');
    return result();
  }

  function hostedRestart(source,name){
     const tree=read(source);
     if(tree.issues.length)throw Error(tree.issues.join(' '));
     const motion=ensure(tree,'MOTION'),block=ensure(ensure(motion,'PRINT'),'RESTART','ON');
     setParam(block,'ON');set(block,'FILENAME','='+name);set(block,'ADD_LAST','NUMERIC');set(ensure(block,'EACH'),'GEO_OPT',1);
     return print(tree);
   }
   return {hostedRestart,fields, groups, choices, parse, defaults, render, kinds, template, structureTemplate};
});

