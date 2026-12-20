import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { androidOrigins } from '../mfa/android-issuance';
import { describe, expect, it } from 'vitest';

const PLAY_APP_SIGNING_SHA256 =
  'DF:DE:32:BD:F4:9C:96:09:E7:60:F4:8D:84:E8:50:E9:53:08:21:E6:0C:F4:0D:87:DB:AB:11:C6:1B:D2:FA:39';
const UPLOAD_KEY_SHA256 =
  'D4:9C:D3:87:60:9E:AD:75:49:09:61:D4:14:C0:78:2D:07:E0:32:AC:57:87:94:17:6C:7F:51:5C:5C:B7:42:4E';
const SHA256_FINGERPRINT_RE = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

interface AssetLinksStatement {
  relation: string[];
  target: {
    namespace: string;
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

describe('Android Digital Asset Links (assetlinks.json)', () => {
  it('publishes a valid statement array with Play App Signing and upload key fingerprints', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    const assetLinksPath = resolve(currentDir, '../../../public/.well-known/assetlinks.json');
    const parsed = JSON.parse(readFileSync(assetLinksPath, 'utf8')) as AssetLinksStatement[];

    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThanOrEqual(1);

    const androidStatement = parsed.find(
      (entry) =>
        entry.target?.namespace === 'android_app' &&
        entry.target?.package_name === 'com.autamedica.android',
    );

    expect(androidStatement).toBeDefined();
    expect(androidStatement?.relation).toContain('delegate_permission/common.handle_all_urls');

    expect(androidStatement?.relation).toContain('delegate_permission/common.get_login_creds');
    const fingerprints = androidStatement?.target.sha256_cert_fingerprints ?? [];
    expect(fingerprints).toContain(PLAY_APP_SIGNING_SHA256);
    expect(fingerprints).toContain(UPLOAD_KEY_SHA256);
    expect(new Set(fingerprints).size).toBe(fingerprints.length);

    expect(androidOrigins).toEqual(fingerprints.map(fp =>
      'android:apk-key-hash:' + Buffer.from(fp.replaceAll(':', ''), 'hex').toString('base64url'),
    ));

    for (const fp of fingerprints) {
      expect(fp).toMatch(SHA256_FINGERPRINT_RE);
    }
  });
});
