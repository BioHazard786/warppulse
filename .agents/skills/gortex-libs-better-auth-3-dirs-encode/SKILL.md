---
name: gortex-libs-better-auth-3-dirs-encode
description: "Work in the _libs/@better-auth +3 dirs · encode area — 137 symbols across 5 files (78% cohesion)"
---

# _libs/@better-auth +3 dirs · encode

137 symbols | 5 files | 78% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_libs/@better-auth/api-key+[...].mjs`
- `web/.output/server/_libs/@better-auth/core+[...].mjs`
- `web/.output/server/_libs/noble__ciphers.mjs`
- `web/.output/server/_ssr/session-CjZ-cOof.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | of |
| `web/.output/server/_libs/@better-auth/api-key+[...].mjs` | checkPartyInfo, validateExtractableOption, isKeyLike, checkCekLength, checkIvLength, ... |
| `web/.output/server/_libs/@better-auth/core+[...].mjs` | verifyProviderIdToken, supportsIdTokenSignIn, nonceMatches, encodeDeterministicId, unsupportedAlg, ... |
| `web/.output/server/_libs/noble__ciphers.mjs` | managedNonce |
| `web/.output/server/_ssr/session-CjZ-cOof.mjs` | decryptOrHashForComparison, rawEncrypt, verifyJWT, getAllSecrets, reserveVerificationValue, ... |

## Connected Communities

- **server/_libs +6 dirs · set** (30 cross-edges)
- **server/_ssr +5 dirs · from** (24 cross-edges)
- **server/_libs +6 dirs · slice** (17 cross-edges)
- **_libs/@better-auth +6 dirs** (9 cross-edges)
- **server/_libs +5 dirs · includes** (6 cross-edges)
- **_libs/@better-auth · check** (4 cross-edges)
- **server/_libs +6 dirs · defineProperty** (4 cross-edges)
- **server/_libs +7 dirs** (3 cross-edges)
- **_libs/@better-auth +3 dirs · createAuthContext** (3 cross-edges)
- **server/_libs +4 dirs · charCodeAt** (3 cross-edges)
- **_libs/@better-auth · validateClaimsSet** (2 cross-edges)
- **server/_libs +5 dirs · getPrototypeOf** (2 cross-edges)
- **server/_libs +4 dirs · max** (2 cross-edges)
- **server/_ssr +3 dirs** (2 cross-edges)
- **_libs/@better-auth · compress** (2 cross-edges)
- **_libs/@better-auth +3 dirs · getCurrentAdapter** (2 cross-edges)
- **.output/server · setCookieCache** (1 cross-edges)
- **.output/server · max** (1 cross-edges)
- **server/_libs · chachaCore** (1 cross-edges)
- **_libs/@better-auth · freeze** (1 cross-edges)
- **.output/server · get** (1 cross-edges)
- **.output/server · set** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-49")
explore(operation:"context", task:"understand _libs/@better-auth +3 dirs · encode", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
