# da-insight-sdk 1.0.46 — the patched build that was in node_modules

Captured 2026-08-28 before upgrading to 1.1.0 for its WATERFALL chart type.

This is NOT the published 1.0.46. Verified by checksum:

    index.esm.js   published 0ccffa6d…  installed f03016e5…   DIFFERENT
    index.cjs.js   published b30465ae…  installed 16b25723…   DIFFERENT
    styles.css     published 1802f1fb…  installed 1802f1fb…   same

The installed bundles are ~1,362 lines shorter than published with 1,951
differing lines, but the PUBLIC CONTRACT is identical — `ChartTypes` and
`IChartConfig` diff clean. So the patch changed rendering behaviour, not API.
What it fixed is not recorded anywhere in this repo: there is no patches/
directory, no `overrides`, no postinstall hook. It was an unmanaged edit to
node_modules, which any `npm install` would have silently discarded.

To restore:

    rm -rf node_modules/da-insight-sdk/dist
    cp -R vendor/da-insight-sdk-1.0.46-patched/dist node_modules/da-insight-sdk/

If the upgrade holds, this directory can go — but only once someone confirms
the behaviour the patch was for is either fixed upstream or no longer needed.
