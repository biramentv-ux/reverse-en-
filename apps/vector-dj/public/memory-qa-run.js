import {memoryChecks} from './memory-qa.js';
const results=[];
for(const [name,run] of memoryChecks){try{results.push({name,pass:true,evidence:await run()});}catch(error){results.push({name,pass:false,error:error.message});}}
document.body.textContent=JSON.stringify(results,null,2);
console.log('VECTOR_MEMORY_AUDIO_RESULT:'+JSON.stringify(results));
