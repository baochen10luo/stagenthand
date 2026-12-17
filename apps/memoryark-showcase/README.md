# MemoryArk Showcase

Static public showcase for MemoryArk YouTube videos.

The site does not store video files. It renders public YouTube embeds, thumbnails, titles, and audience-facing descriptions from `data/videos.json`.

## Data

Regenerate the public data file from the local YouTube reports:

```sh
npm run build:data
npm run check
```

The generator excludes archived/deprecated stories and removes internal work labels from display titles.

## Local Preview

```sh
npm run preview
```

## Cloudflare Pages

Deploy with the configured project name:

```sh
npm run deploy
```

No API tokens should be committed to this directory.
