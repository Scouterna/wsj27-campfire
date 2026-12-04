import { generateKeyPairSync } from "node:crypto"

import { describe, expect, it } from "vitest"

import { decodeJwt, encodeJwt } from "./jwt.ts"
import { generateSigningKey, signingKeyFromPem } from "./keys.ts"

const now = Date.UTC(2027, 6, 30, 8)

describe("a signing key read from PEM", () => {
  it("verifies what the same key signed, under the id the generated key would have", () => {
    const generated = generateSigningKey()
    const pem = generated.privateKey.export({ format: "pem", type: "pkcs8" }).toString()
    const read = signingKeyFromPem(pem)

    expect(read.kid).toBe(generated.kid)
    expect(read.jwk).toEqual(generated.jwk)
    expect(decodeJwt(encodeJwt({ sub: "someone" }, generated), read, { now })).toEqual({
      sub: "someone",
    })
  })

  it("refuses a key that is not RSA", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" })
    const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString()

    expect(() => signingKeyFromPem(pem)).toThrow("Not an RSA key")
  })
})
