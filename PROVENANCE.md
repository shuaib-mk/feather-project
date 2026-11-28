# Provenance & Licensing

## Non-code assets
| Asset | Source | License / status |
|---|---|---|
| `client/public/icon.webp` | App icon (icon.webp and derived 192/512 PNGs): original artwork created for this project by the project owner using Meta AI image generation (Muse). Master: icon-master.png in this repo. No third-party source. | Original to this repo; no third-party source. |
| `client/public/icon-192.png`, `client/public/icon-512.png` | Regenerated in this repo from the same original artwork as `icon-master.png` | Derived from the original artwork above; no third-party source |
| Fonts: Newsreader, Plus Jakarta Sans, Inter, JetBrains Mono | Loaded at runtime from Google Fonts (`fonts.googleapis.com`, see `client/src/theme.css` and `client/index.html`); no font files are vendored in this repo | As published by Google Fonts for each family |
| `ai/backend/landmarks.json` date data | Each entry carries its own `source` URL and `verifiedOn` date inside the file (e.g. timeanddate.com holiday pages, un.org, earthday.org) | Factual calendar dates; sources recorded per entry |
| Demo data (`client/src/lib/demoMode.ts`) | Written for this project; fictional cycles, labelled fictional in the UI | Original to this repo |

## Runtime dependencies (from package.json / package-lock.json only)
| Package | Version (installed) | License (package metadata) |
|---|---|---|
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| react-router-dom | 7.18.5 | MIT |
| @tanstack/react-query | 5.105.0 | MIT |
| zod | 4.6.7 | MIT |

Dev-only tooling (Vite, Tailwind, TypeScript, tsx, esbuild, React plugin) is listed in `package.json` devDependencies and is not shipped in the product runtime.
