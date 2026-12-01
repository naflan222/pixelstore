# GoPro buying guide rollout

Review these drafts using the copy-first workflow on the existing `feat/seo-buying-guides` branch. Its HTML guide templates and guide registry provide the publishing pattern after approval.

| Week | Draft | Ranked AI estimate of monthly AI searches | Before publication |
| --- | --- | ---: | --- |
| 1 | Category and three product pages | — | Merge and verify production URLs after release |
| 2 | [Chest mount vs handheld grip](gopro-chest-mount-vs-handheld-grip.md) | 90 | Get matching sample frames from chest and handheld positions |
| 2 | [Waterproof housing vs lens protector](gopro-waterproof-housing-vs-lens-protector.md) | 80 | Get housing and lens protector packaging photos and verify their model lists |
| 3 | [Beginner travel accessories](best-gopro-accessories-beginner-travel.md) | 120 | Get current kit flat lay and example travel frames |
| 4 | [Cycling and motorcycle mounts](gopro-mounts-cycling-motorcycle.md) | 60 cycling, 80 motorcycle | Check current stock, clamp ranges, windshield thickness and connector options. Get actual fitted photos |
| Later | Surfing accessories | 110 | Verify exact mounts, compatible tethers and water-use specifications before drafting |

At publication, use the existing guide design and render `Article` JSON-LD with the final canonical URL, visible headline, actual byline, and publication date. Include an image only when approved and use the actual modified date for later updates. Link from the relevant category and products, and add the final guide URLs to the sitemap after verifying that they return HTTP 200 and are indexable.

The estimates above are from the Sri Lanka Ranked AI fan-out. Google keyword volume and Google Search Console traffic are separate measures.
