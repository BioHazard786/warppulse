---
name: gortex-server-ssr-9-dirs
description: "Work in the server/_ssr +9 dirs area — 158 symbols across 25 files (83% cohesion)"
---

# server/_ssr +9 dirs

158 symbols | 25 files | 83% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.agents/skills/shadcn/assets/showcase/state-matrix.tsx`
- `web/.output/server/_libs/recharts+[...].mjs`
- `web/.output/server/_libs/tanstack__react-query.mjs`
- `web/.output/server/_ssr/channels-CJn2xZph.mjs`
- `web/.output/server/_ssr/checkbox-DsRoL-zu.mjs`
- `web/.output/server/_ssr/input-DOLSgaT-.mjs`
- `web/.output/server/_ssr/monitor-form-CxFJVKmv.mjs`
- `web/.output/server/_ssr/session-CjZ-cOof.mjs`
- `web/.output/server/_ssr/textarea-Cif1fXoN.mjs`
- `web/src/components/monitor-form.tsx`
- `web/src/components/public-status.tsx`
- `web/src/components/status-page-form.tsx`
- `web/src/components/status.tsx`
- `web/src/db/schema.ts`
- `web/src/lib/auth-factory.test.ts`
- `web/src/lib/use-action.ts`
- `web/src/routes/_app.tsx`
- `web/src/routes/_app/channels.tsx`
- `web/src/routes/_app/maintenance.tsx`
- `web/src/routes/_app/settings.tsx`
- `web/src/routes/invite.$id.tsx`
- `web/src/routes/login.tsx`
- `web/src/routes/setup.tsx`
- `web/src/server/domain/status-pages.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | includes, splice |
| `web/.agents/skills/shadcn/assets/showcase/state-matrix.tsx` | state, previewState |
| `web/.output/server/_libs/recharts+[...].mjs` | getAttrsOfPolarLabel, getLabel, _objectWithoutPropertiesLoose$15, getCartesianPosition, CartesianLabelFromLabelProp, ... |
| `web/.output/server/_libs/tanstack__react-query.mjs` | useQuery |
| `web/.output/server/_ssr/channels-CJn2xZph.mjs` | Dialog |
| `web/.output/server/_ssr/checkbox-DsRoL-zu.mjs` | Checkbox |
| `web/.output/server/_ssr/input-DOLSgaT-.mjs` | Input |
| `web/.output/server/_ssr/monitor-form-CxFJVKmv.mjs` | Switch |
| `web/.output/server/_ssr/session-CjZ-cOof.mjs` | signUpEmail |
| `web/.output/server/_ssr/textarea-Cif1fXoN.mjs` | Textarea |
| `web/src/components/monitor-form.tsx` | MonitorForm, value, TypeFields, HttpFields, num, ... |
| `web/src/components/public-status.tsx` | setDone, busy, submit, done, setKind, ... |
| `web/src/components/status-page-form.tsx` | update, by, submit, form, patch, ... |
| `web/src/components/status.tsx` | Field |
| `web/src/db/schema.ts` | ChannelType |
| `web/src/lib/auth-factory.test.ts` | signUp, cookie, res, email, headers, ... |
| `web/src/lib/use-action.ts` | run, setError, useAction, busy, setBusy, ... |
| `web/src/routes/_app.tsx` | error, run, busy, CreateWorkspace, submit |
| `web/src/routes/_app/channels.tsx` | submit, queryClient, ChannelDialog, config, type, ... |
| `web/src/routes/_app/maintenance.tsx` | setPicked, monitors, create, submit, repeat, ... |
| `web/src/routes/_app/settings.tsx` | start, setup, queryClient, run, busy, ... |
| `web/src/routes/invite.$id.tsx` | InvitePage, run, navigate, signUpAndAccept, error, ... |
| `web/src/routes/login.tsx` | navigate, busy, LoginPage, step, signIn, ... |
| `web/src/routes/setup.tsx` | navigate, submit, run, busy, error, ... |
| `web/src/server/domain/status-pages.ts` | text, error, friendlyUnique |

## Entry Points

- `web/src/components/monitor-form.tsx::MonitorForm`
- `web/.output/server/_libs/recharts+[...].mjs::Label`

## Connected Communities

- **routes/_app +11 dirs** (13 cross-edges)
- **server/domain +8 dirs** (7 cross-edges)
- **server/_libs +3 dirs · createElement** (4 cross-edges)
- **server/_libs +6 dirs · defineProperty** (3 cross-edges)
- **server/_libs +6 dirs · slice** (2 cross-edges)
- **.output/server · map** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-293")
explore(operation:"context", task:"understand server/_ssr +9 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"web/src/components/monitor-form.tsx::MonitorForm"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
