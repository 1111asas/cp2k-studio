# SPDX-License-Identifier: GPL-2.0-or-later
"""Single-request worker for optional desktop scientific packages."""
import json
import math
import os
import sys

# Do not import packages from the open project directory.
sys.path = [p for p in sys.path if p and os.path.abspath(p) != os.getcwd()]
for key in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[key] = '1'


def fail(message):
    raise ValueError(message)


def coordinates(atom):
    return [atom[k] for k in 'xyz']


def preview(model, positions, curve, method, converged, reason=None, **extra):
    for atom, p in zip(model['atoms'], positions):
        atom.update(zip('xyz', map(float, p)))
    return dict(model=model, method=method, curve=curve, initialEnergy=curve[0]['energy'],
                energy=curve[-1]['energy'], maxForce=curve[-1]['maxForce'], energyUnit='eV',
                forceUnit='eV/Å', fixedCount=sum(bool(a.get('fixed')) for a in model['atoms']),
                reason=reason or ('达到力阈值' if converged else '达到迭代上限'),
                converged=bool(converged), **extra)


def optimize(data):
    model, method = data['model'], data['method']
    atoms = model['atoms']
    steps, fmax = data.get('steps', 100), float(data.get('fmax', .05))
    if not isinstance(steps, int) or not 1 <= steps <= 1000 or not 0 < fmax <= 100:
        fail('最大步数范围为 1–1000，力阈值须为 0 到 100 eV/Å 之间的正数。')
    if all(a.get('fixed') and not a.get('fixedAxes') for a in atoms):
        fail('所有原子都已固定。')
    if method == 'EMT':
        allowed = {'Al', 'Ni', 'Cu', 'Pd', 'Ag', 'Pt', 'Au'}
        if any(a['element'] not in allowed for a in atoms):
            fail('EMT 仅开放 Al、Ni、Cu、Pd、Ag、Pt、Au 金属体系。其他体系请转 CP2K 优化。')
        import numpy as np
        from ase import Atoms
        from ase.calculators.emt import EMT
        from ase.constraints import FixAtoms, FixScaled
        from ase.optimize import FIRE
        system = Atoms(symbols=[a['element'] for a in atoms], positions=[coordinates(a) for a in atoms],
                       pbc=model['periodic'], cell=model['cell'])
        fixed = [i for i, a in enumerate(atoms) if a.get('fixed') and not a.get('fixedAxes')]
        constraints = [FixAtoms(indices=fixed)] if fixed else []
        for i, a in enumerate(atoms):
            if a.get('fixedAxes'):
                mask = [k in a['fixedAxes'] for k in 'XYZ']
                if not model['cell']:
                    from ase.constraints import FixCartesian
                    constraints.append(FixCartesian(i, mask=mask))
                else:
                    constraints.append(FixScaled(a=i, mask=mask, cell=system.cell))
        system.set_constraint(constraints)
        system.calc = EMT()
        opt = FIRE(system, logfile=None)
        curve = []
        def record():
            forces = system.get_forces()
            curve.append(dict(step=int(opt.nsteps), energy=float(system.get_potential_energy()),
                              maxForce=float(np.linalg.norm(forces, axis=1).max())))
        opt.attach(record)
        done = opt.run(fmax=fmax, steps=steps)
        return preview(model, system.positions, curve, method, done)
    if method not in ('MMFF94', 'UFF'):
        fail('请选择 MMFF94、UFF 或 EMT。')
    if any(model['periodic']):
        fail('分子力场只用于孤立分子，周期结构请选择适用的金属势或转 CP2K 优化。')
    if len(atoms) > 1000 or any(a['element'] not in {'H','C','N','O','F','P','S','Cl','Br','I','B','Si'} for a in atoms):
        fail('分子力场适用于至多 1000 原子的常见非金属分子。')
    if any(a.get('fixedAxes') for a in atoms):
        fail('RDKit 预优化支持整原子固定。部分方向约束请使用 CP2K 优化。')
    charge = data.get('charge')
    if not isinstance(charge, int):
        fail('请明确分子总电荷。')
    from rdkit import Chem
    from rdkit.Chem import AllChem, rdDetermineBonds
    raw = str(len(atoms))+'\n\n'+'\n'.join(a['element']+' '+' '.join(map(str, coordinates(a))) for a in atoms)+'\n'
    mol = Chem.MolFromXYZBlock(raw)
    if mol is None:
        fail('分子坐标无效。')
    if data.get('bonds'):
        if charge:
            fail('手动键表还需要逐原子形式电荷。请使用键级识别并核对拓扑。')
        mol = Chem.RWMol(mol)
        for i, j, order in data['bonds']:
            if not (1 <= i <= len(atoms) and 1 <= j <= len(atoms) and 1 <= order <= 3):
                fail('请核对键表编号和键级。')
            mol.AddBond(i-1, j-1, [None,Chem.BondType.SINGLE,Chem.BondType.DOUBLE,Chem.BondType.TRIPLE][order])
        mol = mol.GetMol()
        Chem.SanitizeMol(mol)
    elif data.get('perceive') is True:
        rdDetermineBonds.DetermineBonds(mol, charge=charge)
    else:
        fail('请提供键表，或启用根据显式氢与净电荷识别键级并核对预览。')
    if (len(Chem.GetMolFrags(mol)) != 1 or Chem.GetFormalCharge(mol) != charge or
        any(a.GetNumImplicitHs() or a.GetNumRadicalElectrons() for a in mol.GetAtoms())):
        fail('需要单个闭壳层分子。请核对显式氢、净电荷与键级。')
    if method == 'MMFF94':
        if not AllChem.MMFFHasAllMoleculeParams(mol):
            fail('MMFF94 缺少参数，请核对拓扑或选择 UFF。')
        ff = AllChem.MMFFGetMoleculeForceField(mol, AllChem.MMFFGetMoleculeProperties(mol))
    else:
        if not AllChem.UFFHasAllMoleculeParams(mol):
            fail('UFF 缺少参数，请选择其他优化方法。')
        ff = AllChem.UFFGetMoleculeForceField(mol)
    free = []
    for i, a in enumerate(atoms):
        if a.get('fixed'):
            ff.AddFixedPoint(i)
        else:
            free.append(i)
    ff.Initialize()
    factor = 1 / 23.0605478306
    curve = []
    def record(step):
        g = ff.CalcGrad()
        force = max(math.sqrt(sum(g[3*i+j]**2 for j in range(3))) for i in free)
        curve.append(dict(stepLimit=step, energy=ff.CalcEnergy()*factor, maxForce=force*factor))
    record(0)
    used = 0
    reason = None
    while used < steps and curve[-1]['maxForce'] > fmax:
        block = min(5, steps-used)
        status = ff.Minimize(maxIts=block, forceTol=min(1.e-4,fmax/factor), energyTol=1.e-9)
        used += block
        record(used)
        if status == 0 and curve[-1]['maxForce'] > fmax:
            reason = '优化器结束，尚未达到指定力阈值'
            break
    return preview(model, mol.GetConformer().GetPositions(), curve, method, curve[-1]['maxForce'] <= fmax,
                   reason, topology=Chem.MolToSmiles(mol), charge=charge)


def crystallography(data):
    import numpy as np
    import spglib
    model = data['model']
    if not all(model['periodic']):
        fail('空间群分析需要三维周期晶胞。')
    tol = float(data.get('tolerance', 1.e-4))
    if not 0 < tol <= 1:
        fail('对称容差须在 0 到 1 Å 之间。')
    atoms = model['atoms']
    elements, species, indices = {}, {}, []
    for a in atoms:
        symbol = a['element']
        if symbol not in elements:
            elements[symbol] = len(elements)+1
            species[elements[symbol]] = a
        indices.append(elements[symbol])
    cell = np.array(model['cell'])
    scaled = np.linalg.solve(cell.T, np.array([coordinates(a) for a in atoms]).T).T
    system = (cell, scaled, indices)
    ds = spglib.get_symmetry_dataset(system, symprec=tol)
    if ds is None:
        fail('未识别对称性，请检查短接触与容差。')
    def value(k):
        return getattr(ds, k) if hasattr(ds, k) else ds[k]
    groups = {}
    for i, rep in enumerate(value('equivalent_atoms')):
        groups.setdefault(int(rep), []).append(i+1)
    result = dict(number=int(value('number')), symbol=value('international'), tolerance=tol,
                  pointGroup=value('pointgroup'), equivalent=list(groups.values()),
                  wyckoffs=list(value('wyckoffs')))
    if data['action'] == 'symmetry':
        return result
    for a, idx in zip(atoms, indices):
        if a.get('fixedAxes') or any(a.get(k) != species[idx].get(k) for k in ('kind','fixed','group')):
            fail('换胞会合并同元素的不同标记或改变约束方向。请保留原版本并先处理标记或方向约束。')
    converted = spglib.standardize_cell(system, to_primitive=data['action']=='primitive', symprec=tol)
    if converted is None:
        fail('原胞或常规胞转换失败，请核对晶胞和容差。')
    lattice, coords, kinds = converted
    result['model'] = dict(name=model['name']+'-'+data['action'], cell=lattice.tolist(), periodic=[True]*3,
                           atoms=[dict(species[int(kind)], **dict(zip('xyz',map(float,xyz))))
                                  for xyz,kind in zip(coords@lattice, kinds)])
    return result


def expand(data):
    from ase.io import read
    from io import BytesIO
    system = read(BytesIO(data['text'].encode('utf8')), format='cif', index=0, fractional_occupancies=True)
    occupancy = system.info.get('occupancy', {})
    if any(len(d) != 1 or abs(sum(d.values())-1) > 1.e-7 for d in occupancy.values()):
        fail('CIF 包含部分占据或混占。请先选择明确的有序构型。')
    if not system.pbc.all() or len(system) > 30000 or not system.info.get('spacegroup'):
        fail('需要含空间群和完整三维晶胞的有序 CIF。')
    return dict(model=dict(name=data.get('name') or 'CIF', cell=system.cell.tolist(), periodic=[True]*3,
                           atoms=[dict(element=a.symbol, **dict(zip('xyz',map(float,a.position)))) for a in system]),
                symbol=system.info['spacegroup'].symbol, number=int(system.info['spacegroup'].no))


def main(data):
    action = data['action']
    if action == 'detect':
        import importlib.util
        return dict(python=sys.version.split()[0], **{p:importlib.util.find_spec(p) is not None for p in ('ase','rdkit','spglib')})
    if action == 'preopt':
        return optimize(data)
    if action == 'expand':
        return expand(data)
    return crystallography(data)


try:
    print(json.dumps(main(json.load(sys.stdin)), ensure_ascii=True, allow_nan=False))
except ModuleNotFoundError as problem:
    print(json.dumps(dict(error='当前 Python 缺少 '+str(problem.name)+'。请安装该可选包或切换 Python 环境。')))
except Exception as problem:
    print(json.dumps(dict(error=str(problem)[:1000] or '请检查结构与方法是否匹配。')))
