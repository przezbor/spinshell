
export {
  UpdateError,
  errorMessage,
  isUpdateError,
  type UpdateErrorCode,
} from "./errors";
export {
  compareVersions,
  isNewerVersion,
  parseVersion,
  type ParsedVersion,
} from "./version";
export {
  DEFAULT_UPDATE_MANIFEST_URL,
  MAX_UPDATE_ASSET_SIZE,
  RELEASE_REPOSITORY,
  UPDATE_PLATFORMS,
  UPDATE_URL_ENV,
  isUpdatePlatform,
  isValidHttpsUrl,
  parseUpdateAsset,
  parseUpdateManifest,
  platformForRuntime,
  resolveUpdateManifestUrl,
  selectUpdateAsset,
  type UpdateAsset,
  type UpdateManifest,
  type UpdatePlatform,
} from "./manifest";
export { runWithTimeout, type TimeoutOptions } from "./http";
export {
  DEFAULT_DOWNLOAD_TIMEOUT_MS,
  DEFAULT_RENAME_RETRY,
  expectedExecutableName,
  installUpdateAsset,
  isCompiledSpinshellBinary,
  sweepStaleBackups,
  swapExecutable,
  type InstallUpdateAssetOptions,
  type RetryOptions,
  type SwapExecutableOptions,
  type SwapFs,
} from "./install";
export {
  DEFAULT_CHECK_TIMEOUT_MS,
  createDefaultUpdateService,
  createUpdateService,
  type AvailableUpdate,
  type UpdateCheckOptions,
  type UpdateInstallOptions,
  type UpdateService,
  type UpdateServiceOptions,
} from "./service";
