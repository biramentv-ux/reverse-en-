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
module.exports={audioOnlyMediaRequest,approvedAudioPermissionCheck};
