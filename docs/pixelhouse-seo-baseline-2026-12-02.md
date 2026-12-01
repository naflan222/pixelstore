# PixelHouse SEO baseline and verification

## Search data

The latest Ranked AI crawl, completed on 2 December 2026 Sri Lanka time, followed the latest commit on `main` (`3bb2bb7`). It reports 0 critical issues, 9 warning types and 2 notice types. The initially empty result did not include the completed findings. Ranked AI has no tracked Google keywords and its Search Console report returned “Google Search Console is not connected for this project, or no data is available.” GSC Wizard returned `payment_required`, with no active trial or subscription. Google indexing, clicks, impressions, CTR and average position therefore remain unverified.

Use the last 28 settled GSC days against the prior 28 with Sri Lanka and Web Search filters. For this handover, the intended comparison is 2–29 November vs 5 October–1 November 2026, inclusive. Record page totals and query rows for each canonical path.

| Canonical path | Candidate commercial queries | GSC metrics and Google index status |
| --- | --- | --- |
| /gopro-accessories | GoPro accessories Sri Lanka, buy GoPro accessories online | Unavailable |
| /product/50-in-1-accessories-kit-gopro | 50-in-1 GoPro accessories kit Sri Lanka | Unavailable |
| /product/water-proof-diving-case | GoPro waterproof case, GoPro underwater housing Sri Lanka | Unavailable |
| /product/3m-selfie-stick | 3 metre selfie stick, 10 foot action camera selfie stick | Unavailable |

These queries come from the catalog and Ranked AI buyer-intent wording. There is no current Google keyword volume or observed query performance in this baseline. Ranked AI's separate monthly **AI-search estimates** are listed in [the draft schedule](seo-drafts/README.md).

## Live findings and changes

| Priority | URLs | Live evidence and likely impact | Change |
| --- | --- | --- | --- |
| 1 | /product/water-proof-diving-case | Template said 60 m and the catalog description used for JSON-LD said 45 m. The conflicting constraint can mislead shoppers and search systems. | Render clean housing copy and markup keyed to the catalog product. Ask buyers to confirm the supplied housing version and instructions before water use. |
| 2 | All three priority products | The templates contain fixed initial prices while the Product Offer uses the database. Browser hydration updates prices after the page loads. Fixed shipping schema said Rs. 500, while live checkout settings returned Rs. 250 standard, Rs. 500 express and free pickup. | Render price and stock from the catalog in the first response. Remove the fixed shipping promise and preserve configured checkout fees. |
| 3 | /gopro-accessories | The three products were reachable, but links and prices appeared in separate cards or a separate introductory link. The category had no compact comparison with current prices. | Compare all three near the H1, with direct links, live LKR prices, purchase distinctions and COD guidance. |
| 4 | All three priority products | The product heading was visually hidden, key details were inconsistent, and there were no visible category breadcrumbs. | Add visible product headings and relevant questions, product breadcrumbs and matching BreadcrumbList markup. Verified brands are read from the catalog. All three production rows supplied no brand in schema at baseline. |

The four priority URLs returned 200 with self-canonicals and indexable robots directives, appeared in the sitemap and were not disallowed by robots.txt. All 75 sitemap URLs returned 200 without redirects. Ranked AI's five non-indexable warnings covered `/cart`, `/intro`, `/message`, `/profile` and `/shipping-policy`. The four operational pages need no indexability change. The public shipping policy stays accessible and linked while its indexability remains a separate decision. Keep `/camera-trade` noindex and out of the sitemap. Legacy dome port and kit aliases plus out-of-range GoPro, Insta360 and Osmo pagination still redirect as expected.

Ranked AI also flagged render-blocking resources and low-content heuristics across much of the site. A field performance baseline is unavailable. Leave shared asset ordering alone in this release and measure Core Web Vitals before making a sitewide change. Other flagged titles and images fall outside the four revenue URLs.

## Ranked AI mentions

Original Sri Lanka set, measured on 2 December 2026 before changes. Ranked AI reported 6 mentions in 36 checks (17%, rounded). The platform's tracked brand label is “Camera store.” Verify matching aliases before interpreting movement as PixelHouse brand lift.

| Buyer prompt | ChatGPT | Claude | Gemini | Perplexity | Grok | Meta Llama |
| --- | --- | --- | --- | --- | --- | --- |
| Where can I buy GoPro accessories online in Sri Lanka with cash on delivery? | — | — | — | Yes | — | — |
| Where can I buy a 50-in-1 GoPro accessories kit in Sri Lanka? | — | — | Yes | — | — | — |
| Where can I buy an underwater housing for a GoPro HERO12 Black in Sri Lanka? | — | Yes | Yes | — | — | — |
| Where can I buy a 3-metre selfie stick for a GoPro in Sri Lanka? | — | — | — | — | Yes | — |
| Which Sri Lankan online shops sell GoPro chest mounts and helmet mounts? | — | — | — | — | — | — |
| Which online stores in Sri Lanka sell GoPro accessories and deliver islandwide? | — | — | Yes | — | — | — |

A dash means no mention. The two newly tracked comparison prompts (“Is a GoPro chest mount or handheld grip better?” and “Should I use GoPro protective housing or a lens protector?”) each recorded 0 mentions across all six models in their initial checks. Keep these as a separate cohort.

## Facts to confirm before expanding the copy

- Kit: full supplier packing list for the current batch, exact adapter list and supported camera or mount combinations. The existing listing photo shows the major item groups named in the draft.
- Housing: exact physical model, supported GoPro HERO models, included items and written depth documentation. The supplier rating is needed before publishing a numerical depth claim.
- Selfie stick: physical brand, folded length, top connector and included GoPro adapter. The listing photo shows 3 m / 118 inches. Confirm the current batch before adding other dimensions or package details.
- Delivery: COD service boundaries by location, including any courier exceptions. Live checkout settings confirm cash and delivery options, but give no geographic COD coverage rules.

## Review 14 and 28 days after publication

| When | Review | Use the result |
| --- | --- | --- |
| Day 14 | Inspect the live canonical URLs in Search Console. Check indexing, Google-selected canonical, sitemap discovery and initial impressions, clicks and CTR by page and query. Review Sri Lanka Google-organic GA4 landing-page sessions and their product views, add-to-carts and purchases. | Fix indexing or wrong-canonical findings first. If impressions rise while CTR falls for verified buying queries, check titles and snippets against those queries. |
| Day 28 | Compare a settled 28-day period with its prior period. Review impressions, clicks, CTR and average position, GA4 guide-to-product clicks, add-to-carts and purchases by landing page, and the original six and separate two Ranked AI prompts. | Prioritize the guide or related product expansion that earns qualified product clicks and carts. Use verified stock and specifications before deciding whether watersports or mounting content should be next. |

The storefront emits `view_item`, `add_to_cart`, `begin_checkout` and `purchase` in the existing client. Purchase is queued after the API confirms the order. An internal guide-to-product click event is absent. Add and validate a dedicated event when the guide templates publish. GA4 property-side receipt and historical attribution were not verified.
