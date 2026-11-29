import {mountLanguagePack} from './i18n.js';

// The language menu never requests network access or touches music metadata.
function start(){
  let storage=null;
  try{storage=window.localStorage;}catch{}
  try{window.orbitLanguagePack=mountLanguagePack({document,storage});}
  catch(error){
    // Do not block real-time deck/audio startup when localization fails.
    console.warn('ORBIT language pack unavailable:',error.message);
  }
}
if(document.readyState==='loading')
  document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
