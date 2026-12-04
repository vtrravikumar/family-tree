# Printable family tree export

The production family tree includes landscape poster export. It produces a high-resolution PNG, a single-sheet PDF through the browser's print dialog (A2, A1 or A0), or a multi-page PDF split across landscape A3 sheets with 8 mm overlap. Export is available only from the complete **All generations** view. The poster uses the family name as its heading, full profile names, recorded life dates, relationship lines and a legend. Portrait photos are omitted so image-origin restrictions do not corrupt exports.

## Hidden rollout switch

The controls are visible in deployed production builds and hidden during local development unless `VITE_ENABLE_PRINTABLE_TREE_EXPORT=true` is set. They will be available to all users while subscription billing is developed. Do not treat a public build switch as subscription access control: before introducing paid plans, connect the feature to a server-authorized subscription entitlement and verify that non-subscribers cannot invoke the export. Vite variables are public client configuration, not secrets.

PNG rendering is capped at 12,000 pixels on either side and 48 megapixels overall to avoid exhausting browser memory. Tiled PDF export stops above 120 sheets. Users can choose a larger poster size or focus on the complete family set before exporting.
