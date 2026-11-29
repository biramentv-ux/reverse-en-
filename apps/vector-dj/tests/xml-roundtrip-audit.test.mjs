import test from 'node:test';
import assert from 'node:assert/strict';
import {DOMParser} from '@xmldom/xmldom';
import {auditXmlRoundTrip} from '../scripts/audit-xml-roundtrip.mjs';
import {xml} from './helpers/dom.mjs';

test('Independently checks stable supported metadata, cues, grids and playlist references',async()=>{
  const result=await auditXmlRoundTrip(xml,DOMParser);
  assert.equal(result.compatible,true,JSON.stringify(result.differences));
  assert.equal(result.tracks_before,1);
  assert.equal(result.tracks_after,1);
  assert.match(result.source_sha256,/^[0-9a-f]{64}$/);
  assert.match(result.export_sha256,/^[0-9a-f]{64}$/);
  assert.ok(result.exported.includes('<DJ_PLAYLISTS'));
  assert.match(result.limitations.join(' '),/not guaranteed/);
});

test('Rejects false 100% compatibility claims for unknown elements or nested folders',async()=>{
  const unexpected=xml.replace('</DJ_PLAYLISTS>','<PROPRIETARY_EXTENSION/></DJ_PLAYLISTS>');
  const result=await auditXmlRoundTrip(unexpected,DOMParser);
  assert.equal(result.compatible,false);
  assert.ok(result.differences.some(x=>x.kind==='unsupported_xml_elements'));
  const nested=xml.replace('<NODE Type="1" Name="Set"', '<NODE Type="0" Name="Folder"><NODE Type="1" Name="Set"');
  const closed=nested.replace('</NODE></NODE></PLAYLISTS>','</NODE></NODE></NODE></PLAYLISTS>');
  const normalized=await auditXmlRoundTrip(closed,DOMParser);
  assert.equal(normalized.compatible,false);
  assert.ok(normalized.differences.some(x=>x.kind==='nested_folder_structure_flattened'));
});

test('Malformed or unsafe XML cannot silently create a successful audit',async()=>{
  await assert.rejects(auditXmlRoundTrip('<!DOCTYPE x><DJ_PLAYLISTS/>',DOMParser),/DTD/);
  await assert.rejects(auditXmlRoundTrip('',DOMParser),/missing root element|DJ_PLAYLISTS/);
});
