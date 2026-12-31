# Board kit

The shared look of the dashboards linked from [juiceless.cn/boards](https://juiceless.cn/boards/):
cards, tiles, tables, pills, buttons, progress bars, charts, bundled fonts and the
page-view mark in the footer. It is plain HTML, CSS and JavaScript with no framework.

This folder is source code only. It is outside `app/` and `public/`, so the site
build does not publish it. The blog itself does not use these files.

| Path | What it is |
|---|---|
| `assets/blog-starter.html` | Sample page with every component. All figures in it are made up |
| `assets/blog.css` | Shared styles. Colours, sizes and radii are variables at the top |
| `assets/blog-charts.js` | Chart code, `plot(name, options)`. The options are listed at the top |
| `assets/fonts/` | Subsets of IBM Plex renamed Board Sans / Board Mono, as the OFL requires, with the licence |
| `assets/views/` | `views.js` shows the count; `goatcounter.js` is the unmodified upstream script v2.7.0 (ISC) |
| `scripts/board.py` | Puts the shared parts into a page and checks that a page has not drifted |
| `scripts/make_fonts.py` | Rebuilds the font subsets (needs fonttools and brotli) |

Comments and the sample page are in Chinese.

## See the components

Open `assets/blog-starter.html` in a browser. Each block has a note on when to use it
and a copy button.

## Make a board

1. Copy `assets/blog-starter.html`, keep the blocks you need and delete the notes and sample data.
2. Run `python -X utf8 scripts/board.py sync page.html`. It updates the shared parts and puts the
   fonts next to the page. Publish them together with the page.
3. Run `python -X utf8 scripts/board.py check page.html` until everything passes.

Do not edit the parts between the `board-style` markers inside a page: change the file in
`assets/` and run `sync` again.

## Page views

`views.js` counts into this site's GoatCounter account and only on the host names listed in it.
If you reuse the kit, change the account and the host names, or leave the script out.
