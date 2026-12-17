# Imported PPT template inputs

This directory holds reviewed PPTD projects converted from externally supplied PPTX files. They are built into the PPT runtime by `scripts/ppt/prepare-imported-ppt-templates.mjs` after the maintained baseline and Zara packs are generated.

Each template directory contains:

- `metadata.json`: catalog definition, gallery order, fonts, palette, semantics and page references.
- `design.md`: authoring rules and layout index.
- `source-zh/`: authoritative converted PPTD pages, manifest and embedded media.

The build copies `source-zh/` to both `source/` and `source-zh/` so the standard validator, screenshot renderer and artifact contract apply unchanged. Imported templates are not translated by `localize-ppt-templates.mjs` and are not expanded by `enrich-ppt-templates.mjs`.

## Group brand template

`group-ppt-template/` comes from the customer-provided 集团PPT模板（第七版）.pptx. The original PPTX is intentionally not tracked. The conversion produced 22 pages and 677 native objects with 0 unsupported and 0 placeholder objects; 31 objects with shadow, gradient or picture-fill effects were normalized by the PPTD importer. The standard build does not project these inputs into the package. Confirm redistribution rights and the isolated customer build target before enabling `DTT_INCLUDE_GROUP_PPT_TEMPLATE=1`. Standard and customer builds have distinct build-cache keys.

To replace or regenerate the input, convert the PPTX with the repository CLI, review the generated pages, then replace `source-zh/`, `metadata.json` and `design.md`:

```bash
node packages/ppt-runtime/core/lib/bin.js convert <source.pptx> -o .build/company-template-import/project --force --json
node packages/ppt-runtime/core/lib/bin.js check .build/company-template-import/project --json
DTT_INCLUDE_GROUP_PPT_TEMPLATE=1 npm run ppt:build
```

Keep `metadata.json` page references and `design.md` aligned with the reviewed page set. Do not copy generated previews into this directory; the build renders them from `source/`.
