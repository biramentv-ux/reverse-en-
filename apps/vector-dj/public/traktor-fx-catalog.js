// NI Traktor Pro 4 names and single-mode parameter labels are factual
// compatibility references, NOT copied NI algorithms or interchangeable presets.
// Official source: https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html
// Compatibility status is intentionally explicit for every effect.
const definition=(id,kind,params,status='native-approximation',source=
 'https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html')=>Object.freeze({
 id,kind,params:Object.freeze([...params]),status,source
});
const HISTORICAL_MACRO_SOURCE='https://techtools.zendesk.com/hc/en-us/articles/202165534-NEW-MACRO-FX';
const macro=(name,kind='macro')=>definition(name,kind,['MACRO','—','—'],
 'historical-macro-approximation',HISTORICAL_MACRO_SOURCE);
export const TRAKTOR_DECK_FX=Object.freeze([
 definition('Delay','delay',['FILTER','FEEDB','RATE']),
 definition('Reverb','reverb',['HP','LP','SIZE']),
 definition('Flanger','flanger',['SPRD','FEEDB','RATE']),
 definition('Flanger Pulse','flanger-pulse',['SHAPE','FEEDB','AMNT']),
 definition('Flanger Flux','flanger-flux',['FEEDB','PITCH','SPR']),
 definition('Gater','gate',['NOISE','SHAPE','RATE']),
 definition('Beatmasher 2','buffer',['GATE','ROT','LEN'],'buffer-worklet-approximation'),
 definition('Delay T3','delay-pingpong',['FILTER','FEEDB','RATE']),
 definition('Filter LFO','filter-lfo',['D/RNG','SHAPE','RES']),
 definition('Filter Pulse','filter-pulse',['SOFTEN','RES','AMT']),
 definition('Filter','filter',['HP','RES','LP']),
 definition('Filter:92 LFO','filter92-lfo',['D/RNG','SHAPE','RES']),
 definition('Filter:92 Pulse','filter92-pulse',['SOFTEN','RES','AMT']),
 definition('Phaser','phaser',['SPRD','FEEDB','RATE']),
 definition('Phaser Pulse','phaser-pulse',['SHAPE','FEEDB','AMNT']),
 definition('Phaser Flux','phaser-flux',['FEEDB','PITCH','SPR']),
 definition('Reverse Grain','buffer',['PITCH','GRAIN','SPEED'],'buffer-worklet-approximation'),
 definition('Turntable FX','buffer',['AMNT','R.SPD','B.SPD'],'buffer-worklet-approximation'),
 definition('Iceverb','reverb-ice',['ICING','COLOR','SIZE']),
 definition('Reverb T3','reverb-t3',['LP','HP','SIZE']),
 definition('Ring Modulator','ring',['AM-RM','RAW','PITCH']),
 definition('Digital LoFi','buffer',['BIT','SMTH','SRTE'],'buffer-worklet-approximation'),
 definition('Mulholland Drive','drive',['TONE','FEEDB','DRIVE']),
 definition('Transpose Stretch','buffer',['STRCH','GRNSZ','KEY'],'buffer-worklet-approximation'),
 definition('BeatSlicer Buffer','buffer',['BUZZ','STYLE','PAT'],'buffer-worklet-approximation'),
 definition('Formant Filter','formant',['SHARP','TALK','TYP']),
 definition('Peak Filter','peak',['EDGE','FREQ','PUMP']),
 definition('Tape Delay','delay',['FILT','FBK','SPEED']),
 definition('Ramp Delay','delay-ramp',['FILTER','DURATION','RATE']),
 definition('Auto Bouncer','buffer',['TRANS','BEND','PATTERN'],'buffer-worklet-approximation'),
 definition('Bouncer','buffer',['TRANS','FILTER','SPEED'],'buffer-worklet-approximation'),
 // The current NI product page explicitly lists 43 Available Effects. Its
 // online Effect Reference enumerates only the 31 titles above. These twelve
 // historical entries are cross-checked against older Traktor FX listings;
 // confirm the selector in an actual licensed Traktor Pro 4 installation.
 definition('Filter:92','filter92',['HP','RES','LP'],
   'historical-name-confirmed-by-NI-blog','https://www.native-instruments.com/blogs/blog/how-to-use-mix-effects-with-traktor'),
 macro('Wormhole'),macro('LaserSlicer','buffer'),macro('GranuPhase'),
 macro('Bass-o-Matic','buffer'),macro('PolarWind'),macro('EventHorizon'),
 macro('Zzzurp'),macro('FlightTest'),macro('Strrretch (Slow)','buffer'),
 macro('Strrretch (Fast)','buffer'),macro('DarkMatter')
]);
export const TRAKTOR_MIXER_FX=Object.freeze([
 definition('Filter','filter',['AMOUNT'],'native-approximation'),
 definition('Reverb','reverb',['AMOUNT']),
 definition('Dual Delay','delay',['AMOUNT']),
 definition('Noise','noise',['AMOUNT']),
 definition('Time Gater','gate',['AMOUNT']),
 definition('Flanger','flanger',['AMOUNT']),
 definition('Barber Pole','phaser',['AMOUNT'],'approximation-not-pitch-illusion'),
 definition('Dotted Delay','delay',['AMOUNT']),
 definition('Modern Krush','drive',['AMOUNT'])
]);
export const DECK_FX_BY_NAME=new Map(TRAKTOR_DECK_FX.map(item=>[item.id,item]));
export const MIXER_FX_BY_NAME=new Map(TRAKTOR_MIXER_FX.map(item=>[item.id,item]));
export const availableDeckFx=()=>TRAKTOR_DECK_FX;
export const catalogStats=()=>({
 deckFx:TRAKTOR_DECK_FX.length,mixerFx:TRAKTOR_MIXER_FX.length,
 enabledDeckFx:availableDeckFx().length,workletFx:TRAKTOR_DECK_FX.filter(x=>x.kind==='buffer').length,
 sourceVerifiedReference:31,historicalCandidates:12
});
