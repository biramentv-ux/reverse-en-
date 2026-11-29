// Testable Electron-only media permission policy. No renderer privilege bridge.
// Browser-owned DVS line input may request audio, never camera/screen capture.
function audioOnlyMediaRequest(permission,details){
  return permission==='media'&&Array.isArray(details?.mediaTypes)&&
    details.mediaTypes.length===1&&details.mediaTypes[0]==='audio';
}
function approvedAudioPermissionCheck(permission,details,allowed){
  return permission==='media'&&allowed===true&&
    // Chromium may omit mediaType on preflight checks. Actual requests MUST
    // independently pass audioOnlyMediaRequest, so this does not allow video.
    (details?.mediaType===undefined||details.mediaType==='audio'||
     details.mediaType==='unknown');
}

// Only known DJ hardware USB vendors can appear in Electron's explicit HID
// chooser. This is an allowlist, NOT a factory mapping or any device grant.
const DJ_HID_VENDOR_IDS=Object.freeze([0x17cc,0x2b73,0x08e4]);
function eligibleDjHidDevices(devices){
  if(!Array.isArray(devices))return [];
  const ids=new Set(),selected=[];
  for(const device of devices){
    if(!device||!DJ_HID_VENDOR_IDS.includes(device.vendorId)||
       !Number.isInteger(device.productId)||device.productId<0||
       device.productId>65535||typeof device.deviceId!=='string'||
       device.deviceId.length<1||device.deviceId.length>256||
       ids.has(device.deviceId))continue;
    ids.add(device.deviceId);
    selected.push({deviceId:device.deviceId,
      vendorId:device.vendorId,productId:device.productId,
      name:String(device.name||'DJ HID device').slice(0,100)});
    if(selected.length>=8)break; // bounded native chooser
  }
  return selected;
}
module.exports={audioOnlyMediaRequest,approvedAudioPermissionCheck,
  DJ_HID_VENDOR_IDS,eligibleDjHidDevices};
