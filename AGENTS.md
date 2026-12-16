# kuna-models: runbook

A small PUBLIC GitHub Pages site (served from `docs/` on `main`) that shows finished 3D models in a
`<model-viewer>` with an animation picker. Models come from `starljos/kuna-3d` (the private workshop);
this repo only holds the published GLBs and the page. Roadmap: kuna-3d#8, child kuna-3d#14.
It is a fan-made showcase, not affiliated with the game's publisher, `noindex` on every page.

## Rules

- **Licence.** A derivative model is offered under its source's licence. The first is CC BY-NC-SA 4.0
  (non-commercial, share-alike, credit). Every model page must show the source model name, author and
  link, the licence, and the fan-made / not-affiliated line. `tools/pull-model.mjs` refuses a new model
  without source name, author, link and licence. Never publish a model whose licence forbids it.
- **No spoilers.** No game scenario or monster rules in titles, notes or text. Titles are chosen by Marek.
- **No `ar` attribute** on the viewer. Orbit and zoom only; auto-rotate stops while a clip plays.
- **No hardcoded clip names.** The page reads `availableAnimations` from the loaded GLB.
- Plain core glTF only (no Draco/meshopt/KTX2) and 0 validator errors; a push to `main` goes live in ~30 s.
- Never `git add -A`; stage named files. `node_modules/` and `.tmp/` are ignored.

## Layout

- `docs/index.html` lists visible models from `docs/models.json`; `docs/model.html?m=<id>` is the viewer.
- `docs/models.json`: per model `id, title, glb, tris, sizeBytes, source{name,author,url,repo,path,commit},
  licence{name,url}, notes, hidden`. `hidden: true` keeps it off the index (page still opens by id).
- `docs/models/<id>/model.glb`: the GLB. `test-a` and `test-b` are throwaway generated cubes
  (clips spin/bob and wave/jump/idle), hidden from the index; delete them once real models exist
  and the check still has one animated model to run on.

## Adding a model

```
npm install
node tools/pull-model.mjs --id <id> --path <path of the GLB in kuna-3d> --commit <pinned hash> \
  --title "<title>" --source-name "<source model>" --author "<author>" --source-url <link> \
  --licence "CC BY-NC-SA 4.0" --licence-url https://creativecommons.org/licenses/by-nc-sa/4.0/
```

It takes the committed bytes (`git show <commit>:<path>`, not the working tree), validates them, fails on any
error, writes `docs/models/<id>/model.glb`, and records tris, size and the source commit. On a re-pull the
source fields are optional. Then `npm run validate`, `npm run check`, commit the named files.

## Commands

- `npm run validate`: Khronos glTF validator on every GLB under `docs/`; exit 1 on any error.
- `npm run check`: headless Chrome (`playwright-core`, system Chrome, fresh profile; needs network for the
  model-viewer CDN) asserts per model that the buttons equal the clips in the GLB, noindex, the credit block,
  auto-rotate behaviour and duration. Screenshots land in `.tmp/`.
- `npm run serve`: local static server for `docs/` (default port 8080).
- `npm run make-test`: regenerate the two test GLBs and their `models.json` entries.
