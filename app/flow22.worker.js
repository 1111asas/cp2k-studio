// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
importScripts('../domain/monitor.js');
let monitor;
self.onmessage=({data})=>{
  try{
    monitor??=CPMonitor.create({runType:data.runType,maxPoints:300});
    monitor.feed(data.chunk);
    if(!data.last)return self.postMessage({more:true});
    const s=monitor.end('completed');
    const series=s.series.optEnergy?.length?s.series.optEnergy:s.series.energy;
    self.postMessage({result:{status:s.status,step:s.step,geometryStatus:s.geometryStatus,
      scfConverged:s.scfConverged,maxForce:s.maxForce,energy:s.optEnergy??s.energy,
      trace:series.slice(-240).map(({x,y})=>[x,y])}});
  }catch(e){self.postMessage({error:e.message});}
};
