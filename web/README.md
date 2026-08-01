# GhostCite — web

Next.js App Router frontend for the GhostCite API. Two pages: `/` checks a
paper, `/findings` reports the bulk-run numbers.

## Running

The API must be up first (see the repo root README). Then:

```bash
npm install
npm run dev
```

Everything is fetched from the browser, so the API's `CORS_ORIGINS` must
include this origin.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Where the GhostCite API lives. Inlined at **build** time, which is why `docker-compose.yml` passes it as a build arg rather than a runtime env var. |
| `NEXT_PUBLIC_REPO_URL` | *(unset)* | Optional. Set it to turn the `docs/methodology.md` references on `/findings` into links; unset, they render as plain filenames rather than dead links. |

## Layout

- `lib/types.ts` — mirrors the pydantic models in `api/ghostcite/checker.py`.
- `lib/api.ts` — typed fetch wrapper. Distinct error classes for 404, 502, 500
  and an unreachable API; each maps to its own message.
- `lib/status.ts` — the single source of truth for timing labels, glosses and
  the generated `post_retraction_count` sentence.
- `components/` — presentational. Only `Checker` and `LiveStats` are client
  components, because only they hold state.

## Design constraints

Colour carries meaning and nothing else is coloured: severity is encoded as a
**shape** (filled glyph = retraction, hollow = concern), timing as the
**colour** of that glyph, and only `post_retraction` gets the alarm colour.
Both distinctions are also written out as text on every hit, so neither
depends on colour or shape alone.

There are no webfonts. The stack is Charter/Georgia for paper titles,
system-ui for chrome, ui-monospace for identifiers and figures — nothing to
fetch at build or run time.

## Checks

```bash
npx tsc --noEmit
npm run build
```

`next lint` was removed in Next.js 16; run `npx eslint .` directly.
