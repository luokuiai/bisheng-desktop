function desktopArtifactPrefix(prefix = process.env.DESKTOP_ARTIFACT_PREFIX ?? 'luokui-ai') {
  if (prefix !== 'luokui-ai' && prefix !== 'tantan-ai') {
    throw new Error(`Unsupported desktop artifact prefix: ${prefix}`)
  }
  return prefix
}

function desktopInstallerNames(prefix = desktopArtifactPrefix()) {
  return {
    macArm64: `${prefix}-mac-arm64.dmg`,
    macX64: `${prefix}-mac-x64.dmg`,
    windowsX64: `${prefix}-windows-x64-setup.exe`
  }
}

module.exports = { desktopArtifactPrefix, desktopInstallerNames }
