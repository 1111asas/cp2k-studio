'use strict';
importScripts('../domain/inputs.js');
onmessage=({data:{id,config,base}})=>postMessage({id,out:CPInputs.render(config,base)});
