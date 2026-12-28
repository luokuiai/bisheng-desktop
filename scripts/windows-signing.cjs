const SIGNING_MODES = new Set(['certum'])

function requireValues(env, names) {
  const missing = names.filter(name => !env[name]?.trim())
  if (missing.length > 0) {
    throw new Error(`Missing Windows signing environment: ${missing.join(', ')}`)
  }
}

/**
 * Windows signing is opt-in so local source builds and development packages
 * keep working without a certificate. Release CI sets
 * DESKTOP_WINDOWS_SIGNING=certum and provides the Certum SimplySign TOTP seed.
 */
function getWindowsSigningConfig(env = process.env) {
  const mode = env.DESKTOP_WINDOWS_SIGNING?.trim()
  if (!mode) return {}
  if (!SIGNING_MODES.has(mode)) {
    throw new Error(`Unsupported DESKTOP_WINDOWS_SIGNING mode: ${mode}`)
  }

  requireValues(env, ['CERTUM_EMAIL', 'CERTUM_OTP', 'WINDOWS_PUBLISHER_NAME'])

  return {
    signExecutable: true,
    verifyUpdateCodeSignature: true,
    forceCodeSigning: true,
    // electron-builder otherwise signs every .exe under the app directory,
    // including Microsoft-signed helpers such as node-pty's OpenConsole.exe
    // and unsigned third-party runtimes under resources/. ssign refuses files
    // that already carry a signature, so only sign the artifacts we ship.
    signExts: ['TanTan-AI.exe', '-setup.exe', '__uninstaller.exe', '!.exe'],
    signtoolOptions: {
      sign: './scripts/ssign-windows-hook.mjs',
      signingHashAlgorithms: ['sha256'],
      publisherName: env.WINDOWS_PUBLISHER_NAME.trim()
    }
  }
}

module.exports = { getWindowsSigningConfig }
