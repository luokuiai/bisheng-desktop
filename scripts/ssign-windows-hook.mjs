import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/**
 * Build ssign arguments without ever passing the TOTP seed on the command
 * line. ssign reads CERTUM_EMAIL/CERTUM_OTP from the environment and signs
 * the file in place.
 */
export function buildSsignArgs({ target, name, url, timestampUrl }) {
  const args = ['--name', name, '--url', url]
  if (timestampUrl) args.push('--timestamp-url', timestampUrl)
  args.push(target)
  return args
}

export async function signWindowsFile(path) {
  const email = process.env.CERTUM_EMAIL?.trim()
  const otp = process.env.CERTUM_OTP?.replace(/\s+/g, '')
  if (!email || !otp) {
    throw new Error('Missing CERTUM_EMAIL or CERTUM_OTP for Windows signing')
  }

  const executable = process.env.SSIGN_PATH?.trim() || 'ssign'
  const args = buildSsignArgs({
    target: path,
    name: process.env.WINDOWS_SIGN_NAME?.trim() || 'TanTan-AI',
    url: process.env.WINDOWS_SIGN_URL?.trim() || 'https://www.dshdesktop.com',
    timestampUrl: process.env.CERTUM_TSA_URL?.trim() || 'http://time.certum.pl/'
  })

  const { stdout, stderr } = await execFileAsync(executable, args, {
    env: { ...process.env, CERTUM_EMAIL: email, CERTUM_OTP: otp },
    timeout: 5 * 60 * 1000,
    windowsHide: true
  })
  if (stdout) process.stdout.write(stdout)
  if (stderr) process.stderr.write(stderr)
}

export async function sign({ path }) {
  await signWindowsFile(path)
}
