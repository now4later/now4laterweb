import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

function getKey() {
  const encoded = process.env.CREDIT_REPORT_ENCRYPTION_KEY ?? "";
  if (!/^[0-9a-fA-F]{64}$/.test(encoded)) {
    throw new Error("CREDIT_REPORT_ENCRYPTION_KEY must be a 32-byte hex key.");
  }
  return Buffer.from(encoded, "hex");
}

export function encryptCreditReport(content: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const encryptedContent = Buffer.concat([cipher.update(content), cipher.final()]);
  return { encryptedContent, encryptionIv: iv, encryptionAuthTag: cipher.getAuthTag() };
}

export function decryptCreditReport(input: {
  encryptedContent: Uint8Array;
  encryptionIv: Uint8Array;
  encryptionAuthTag: Uint8Array;
}) {
  const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(input.encryptionIv));
  decipher.setAuthTag(Buffer.from(input.encryptionAuthTag));
  return Buffer.concat([
    decipher.update(Buffer.from(input.encryptedContent)),
    decipher.final(),
  ]);
}
