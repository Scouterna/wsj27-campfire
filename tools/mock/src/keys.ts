import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from "node:crypto"

/**
 * The RSA key the auth service signs its access tokens with, and the JSON Web Key it publishes
 * for verifying them. The real service reads its key from a secret; the mock makes one when it
 * starts, so a restart invalidates every token it minted – as rotating the secret would. Only
 * the journey spike in the dev environment is handed the auth service's key instead.
 */
export interface SigningKey {
  /**
   * The public half as a JSON Web Key, in the member order the service's `/certs` sends.
   */
  readonly jwk: Readonly<Record<string, string>>
  /**
   * The key id, the public key's RFC 7638 thumbprint, which is how joserfc names a key.
   */
  readonly kid: string
  readonly privateKey: KeyObject
  readonly publicKey: KeyObject
}

/**
 * Generates a fresh 2048-bit RSA signing key.
 * @returns The key, its id, and its published form.
 */
export function generateSigningKey(): SigningKey {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
  return signingKeyOf(privateKey, publicKey)
}

/**
 * Reads the signing key a real auth service runs with, so tokens it signed verify here.
 * @param pem The RSA private key in PEM.
 * @returns The key, with the same id the service publishes for it.
 * @throws {Error} When the PEM is not an RSA private key.
 */
export function signingKeyFromPem(pem: string): SigningKey {
  const privateKey = createPrivateKey(pem)
  return signingKeyOf(privateKey, createPublicKey(privateKey))
}

/**
 * Names a key pair and builds its published form.
 * @param privateKey The private half.
 * @param publicKey The public half.
 * @returns The signing key.
 */
function signingKeyOf(privateKey: KeyObject, publicKey: KeyObject): SigningKey {
  const { e, kty, n } = publicKey.export({ format: "jwk" })
  if (e === undefined || kty !== "RSA" || n === undefined) {
    throw new Error("Not an RSA key")
  }
  // RFC 7638 hashes the required members in lexicographic order, with no whitespace.
  const kid = createHash("sha256").update(JSON.stringify({ e, kty, n })).digest("base64url")
  return {
    jwk: { n, e, kty, kid, use: "sig", alg: "RS256" },
    kid,
    privateKey,
    publicKey,
  }
}
