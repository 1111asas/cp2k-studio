// SPDX-License-Identifier: GPL-2.0-or-later
// CP2K basis/pseudopotential file headers have the form "Element Name [alias ...]".
// The subsequent rows of numbers never supply a selectable name.
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.Catalog=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const elements=new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn '+
    'Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb '+
    'Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm '+
    'Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' '));
  const numeric=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?$/;
  function index(text){
    if(typeof text!=='string')throw new TypeError('请提供基组或赝势数据的原始文本。');
    const map=new Map();
    for(const line of text.split(/\r\n?|\n/)){
      const match=/^\s*([A-Za-z]{1,2})[ \t]+([^#!]+)/.exec(line);
      if(!match)continue;
      const el=match[1][0].toUpperCase()+match[1].slice(1).toLowerCase();
      if(!elements.has(el))continue;
      const names=match[2].trim().split(/\s+/);
      if(!names[0]||numeric.test(names[0]))continue;
      for(const name of names){
        if(numeric.test(name))break;
        // Pople-style names may start with digits and include +, *, commas
        // and parentheses. Preserve exact spelling and library order.
        if(!/[a-z]/i.test(name)||/[<>"'&]/.test(name))continue;
        if(!map.has(el))map.set(el,new Set());
        map.get(el).add(name);
      }
    }
    return Object.fromEntries([...map].map(([el,names])=>[el,[...names]]));
  }
  return {index};
});
