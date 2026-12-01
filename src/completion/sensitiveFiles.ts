import { realpath } from 'fs/promises';

// Fail closed for paths that commonly contain credentials or private keys.
export function isSensitivePath(filePath: string): boolean {
  const parts = filePath.toLowerCase().split(/[\\/]+/).filter(Boolean);
  const name = parts[parts.length - 1] ?? '';
  if (!name) return true;
  if (parts.some((part) => ['.ssh', '.aws', '.gnupg', '.azure', '.kube', '.docker'].includes(part))) return true;
  if (parts.some((part, index) => part === 'gcloud' && parts[index - 1] === '.config')) return true;
  if (/^\.env(?:$|[._-])/.test(name)) return true;
  if (/\.(?:pem|key|p12|pfx|p8|jks|keystore|asc|kdbx)$/.test(name)) return true;
  if (/^(?:id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|authorized_keys|known_hosts|\.netrc|\.npmrc|\.pypirc|\.git-credentials|credentials(?:\.[^.]+)?|secrets?(?:\.[^.]+)?|service[-_]?account(?:\.[^.]+)?)$/.test(name)) return true;
  return false;
}

export async function isSafeLocalFile(scheme: string, filePath: string): Promise<boolean> {
  if (scheme !== 'file' || isSensitivePath(filePath)) return false;
  try {
    return !isSensitivePath(await realpath(filePath));
  } catch {
    return false;
  }
}
