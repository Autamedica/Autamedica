import { createHash, verify } from 'node:crypto';

/**
 * Verify only the single, detached RSA/SHA-256 profile produced by signPdfWithP12.
 * Trust comes from the professional's registered AC fingerprint, never a
 * certificate supplied by the PDF itself. Unsupported formats fail closed.
 */
export async function verifyPrescriptionSignature(
  bytes: Uint8Array, fingerprint: string, issued: number,
): Promise<boolean> {
  const pdf = Buffer.from(bytes);
  const marker = pdf.indexOf('/ByteRange');
  if (marker < 0 || marker !== pdf.lastIndexOf('/ByteRange')) return false;
  const range = /^\/ByteRange \[0 (\d+) (\d+) (\d+)\]/.exec(pdf.toString('latin1', marker, marker + 80));
  if (!range) return false;
  const [, start, end, length] = range.map(Number);
  // The only unsigned bytes must be the hex Contents slot itself.
  if (start <= marker || end + length !== pdf.length || length <= 0
    || end - start !== 2 * 8192 + 2 || pdf.toString('latin1', start - 10, start + 1) !== '/Contents <'
    || pdf[end - 1] !== 0x3e) return false;
  const hex = pdf.toString('latin1', start + 1, end - 1);
  if (!/^[0-9a-f]+$/i.test(hex)) return false;

  // Same optional dependency as the issuer. A missing decoder or malformed
  // container is handled as unverified by the public route.
  const forge = (await import('node-forge')).default;
  const { asn1, pki } = forge;
  const input = forge.util.createBuffer(forge.util.hexToBytes(hex));
  const cms = forge.pkcs7.messageFromAsn1(asn1.fromDer(input, { parseAllBytes: false }));
  const signer = cms.rawCapture;
  if (input.getBytes().replaceAll('\0', '') || cms.type !== pki.oids.signedData
    || signer.content || signer.signerInfos?.length !== 1
    || asn1.derToOid(signer.digestAlgorithm) !== pki.oids.sha256
    || asn1.derToOid(signer.signatureAlgorithm[0].value) !== pki.oids.rsaEncryption) return false;

  const attributes = signer.authenticatedAttributes;
  const digest = createHash('sha256').update(pdf.subarray(0, start)).update(pdf.subarray(end))
    .digest().toString('latin1');
  const attribute = (oid: string) => {
    const matches = attributes.filter(({ value }) => asn1.derToOid(value[0].value) === oid);
    if (matches.length !== 1 || matches[0].value[1].value.length !== 1) return null;
    return matches[0].value[1].value[0].value;
  };
  if (attribute(pki.oids.messageDigest) !== digest
    || attribute(pki.oids.contentType) !== asn1.oidToDer(pki.oids.data).getBytes()) return false;

  // CMS signs the DER SET OF attributes, including the digest of both ranges.
  const set = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SET, true, attributes);
  const signed = Buffer.from(asn1.toDer(set).getBytes(), 'latin1');
  for (const cert of cms.certificates) {
    const der = asn1.toDer(pki.certificateToAsn1(cert)).getBytes();
    if (createHash('sha256').update(der, 'latin1').digest('hex') !== fingerprint) continue;
    if (cert.serialNumber !== forge.util.bytesToHex(signer.serial)
      || !(cert.validity.notBefore.getTime() <= issued && cert.validity.notAfter.getTime() > Date.now())) return false;
    return verify('sha256', signed, pki.publicKeyToPem(cert.publicKey), Buffer.from(signer.signature, 'latin1'));
  }
  return false;
}
