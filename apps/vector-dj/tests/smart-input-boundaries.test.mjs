import test from 'node:test';
import assert from 'node:assert/strict';
import {matchSmartRule,validateSmartRule,playCountOf,nextPlayCount} from '../public/smart-playlists.js';

test('play counts accept only nonnegative safe integer values and decimal import strings',()=>{
  const imported=value=>playCountOf({rekordbox:{attributes:{PlayCount:value}}});
  for(const [value,expected] of [['7',7],[' 0007 ',7],[0,0],[12,12],['9007199254740991',Number.MAX_SAFE_INTEGER]])assert.equal(imported(value),expected);
  for(const value of ['-2','1.5','Infinity','NaN','1e3','0x10','9007199254740992','',true,-1,1.2,Infinity])assert.equal(imported(value),0,String(value));
  assert.equal(playCountOf({playCount:0,rekordbox:{attributes:{PlayCount:'7'}}}),0);
  for(const value of [-1,1.2,Infinity,Number.MAX_SAFE_INTEGER+1,'8'])assert.equal(playCountOf({playCount:value,rekordbox:{attributes:{PlayCount:'7'}}}),7,String(value));
});

test('date rules reject impossible calendar dates and retain valid leap days',()=>{
  const rule=(op,value)=>({field:'dateAdded',op,value});
  for(const invalid of ['2027-02-29','2027-02-31','2027-00-01','2027-13-01','2027-04-31','2027-12-00','0000-01-01','1900-02-29'])assert.throws(()=>validateSmartRule(rule('gte',invalid)),invalid);
  assert.throws(()=>validateSmartRule(rule('between','2024-02-29:2024-02-30')));
  for(const valid of ['2024-02-29','2000-02-29','2027-01-01','0001-01-01','9999-12-31'])assert.equal(validateSmartRule(rule('gte',valid)).value,valid);
  assert.equal(validateSmartRule(rule('between','2024-02-29:2024-03-01')).value,'2024-02-29:2024-03-01');
});

test('lastDays is an inclusive local-calendar range ending today, excluding future or impossible dates',()=>{
  const now=new Date(2027,0,3,12),rule={field:'dateAdded',op:'lastDays',value:'3'};
  for(const [date,expected] of [['2027-01-01',true],['2027-01-03',true],['2026-12-31',false],['2027-01-04',false],['2027-02-31',false],['2027-99-01',false],['2027-01-02\n',false]])assert.equal(matchSmartRule({addedAt:date},rule,now),expected,date);
  assert.equal(matchSmartRule({rekordbox:{attributes:{DateAdded:'2027-01-02'}}},rule,now),true);
  assert.equal(matchSmartRule({rekordbox:{attributes:{DateAdded:'2027-01-04'}}},rule,now),false);
  assert.equal(matchSmartRule({addedAt:'2027-02-31'},{field:'dateAdded',op:'gte',value:'2027-01-01'},now),false);
  const monthEnd=new Date(2024,2,1,12);
  for(const [date,expected] of [['2024-02-29',true],['2024-03-01',true],['2024-02-28',false],['2024-03-02',false]])assert.equal(matchSmartRule({addedAt:date},{field:'dateAdded',op:'lastDays',value:'2'},monthEnd),expected,date);
});

test('play count increments safely and saturates at the largest exact integer',()=>{
  assert.equal(nextPlayCount({rekordbox:{attributes:{PlayCount:'7'}}}),8);
  assert.equal(nextPlayCount({rekordbox:{attributes:{PlayCount:'Infinity'}}}),1);
  assert.equal(nextPlayCount({playCount:Number.MAX_SAFE_INTEGER}),Number.MAX_SAFE_INTEGER);
});
