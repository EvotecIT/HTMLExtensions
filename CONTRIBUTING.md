# Contributing to HTMLExtensions

Thanks for improving HTMLExtensions. This repo ships small client‑side helpers (DataTables, ApexCharts, etc.).

## Project Layout

- `sources/<category>/<plugin>/` — Author your source files here (JS/CSS). Do not include license/version headers.
- `sources/<category>/<plugin>/bundle.json` — Optional build manifest (see below).
- `dist/` — Auto‑generated build artifacts with versioned headers. Never edit by hand.
- `scripts/build.js` — Build script (Node.js). Handles banner injection, bundling, minify, and validation.

## Authoring a Plugin

1) Create a folder under `sources/<category>/<plugin>/` and add your JS and/or CSS files.

2) (Optional) Add `bundle.json` to control output name and file order:

```
{
  "name": "datatables.columnHighlighter",
  "js": ["datatables.columnHighlighter.js"],
  "css": []
}
```

- `name` sets the output base file name: `dist/<name>.js`, `dist/<name>.min.js` (and `.css` if any).
- If `bundle.json` is omitted, the build script will bundle all `.js` and `.css` in alphanumeric order and use `<category>.<plugin>` as the base name.

3) Keep source files header‑free. The build injects a header with:
- Package version (from `package.json`)
- Copyright: `© 2011–<year> Przemyslaw Klys @ Evotec`
- License: MIT
- Build timestamp

## Build Locally

From the repository root:

```
npm ci
npm run format
npm run build
```

Outputs go to `dist/` and include both readable and minified files.

## Unit Tests

`npm run test:unit` runs the sources against DataTables 1.x and 2.x in jsdom. It needs only Node.js.

## Browser Regression Tests

Install the .NET 10 SDK as well as Node.js, then run:

```sh
npm ci
npm run build
npm run test:browser
```

`npm test` runs both suites. The Node.js tests keep the extension assertions in JavaScript and use the test-only
HtmlTinkerX runner to install Chromium, open browser sessions, and collect results.
They exercise the extensions against every supported DataTables major version (the version list is in
`tests/support/browser.cjs`), and the toggle workflow at desktop and compact viewport sizes. Linux
environments that need browser system libraries can run the installation step with
`HTMLTINKERX_PLAYWRIGHT_WITH_DEPS=true`, as the test workflow does. These tools are
development requirements; the published npm package contains only `dist/`.

## Publishing

Publishing is automated via GitHub Actions:

- Push a tag `vX.Y.Z` to trigger CI publish, or run the workflow manually with the version input.
- Set `NPM_TOKEN` as a repository secret with publish access.

The workflow:

1) Optionally syncs `package.json` version from the tag or input.
2) Runs `npm run format` and `npm run build`.
3) Publishes `dist/` to npm with the banner injected.

## Coding Style

- Use Prettier (`npm run format`). See `.prettierrc.json`.
- Keep changes minimal and focused; avoid adding heavy dependencies.
- Prefer small, composable utilities over monoliths.

## Versioning

- Bump `package.json` before tagging (or let the workflow set it using the tag).
- The banner must match the package version; the build script validates this.

## Questions

Open an issue or ping @PrzemyslawKlys.
