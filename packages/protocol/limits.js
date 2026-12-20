const MiB=1024*1024;

// A version pays for its serialized source and each referenced blob once.
// The private library also includes unreferenced and older uploads.
export const worldLimits=Object.freeze({
  versionBytes:256*MiB, sourceBytes:8*MiB, sourceFiles:256,
  assetBytes:16*MiB, assetNames:128,
  libraryBytes:1024*MiB, libraryFiles:1024
});
export const encodedAssetLength=4*Math.ceil(worldLimits.assetBytes/3);
// Allow room for RPC metadata. These are transport guards, not storage quotas.
export const uploadBodyLimit=encodedAssetLength+64*1024;
export const sourceBodyLimit=worldLimits.sourceBytes+128*1024;
export const limitsGuide=`Chamber Cloud: ${worldLimits.versionBytes/MiB} MiB per version including serialized source (${worldLimits.sourceBytes/MiB} MiB, ${worldLimits.sourceFiles} files) and unique media (${worldLimits.assetBytes/MiB} MiB/file, ${worldLimits.assetNames} references). World library: ${worldLimits.libraryBytes/MiB} MiB, ${worldLimits.libraryFiles} unique files.`;
