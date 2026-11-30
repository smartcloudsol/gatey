---
name: gatey-components
description: Inspect and prepare Gatey authentication components
---
# Inspect and prepare Gatey authentication components

Inspect the tools advertised by the connected site before invoking an ability. Use the exposed name and input schema for that connection; availability and permissions vary.

1. Call `gatey/get-runtime-capabilities` and `gatey/list-components` to inspect readiness and available components.
2. Call `gatey/get-component-schema` with the selected `component`. Build `spec` from the returned semantic schema and current site configuration.
3. Call `gatey/materialize-component` with `component` and `spec`, then `gatey/validate-block-tree` with the returned candidate blocks when validation is needed. Materialization creates canonical blocks without saving a post. Use the site's existing governed draft workflow to place them; do not claim they were saved or published.

Respect missing requirements and validation errors. Do not invent component attributes or bypass site restrictions.

Available components include authenticator, authenticator-custom-area, form-fields and account-attribute. `gatey/get-site-settings` returns allowlisted non-secret settings. Readiness does not prove a user can authenticate.

With Site Builder access, `gatey/get-admin-settings` shows the active WordPress profile’s sign-in setup and presentation settings. `gatey/get-pro-settings` reads the matching server-side Foundation configuration and reports which Pro API registrations and custom providers are present. Use the Gatey admin UI for changes affecting sign-in, role mappings or account protection.

`gatey/update-presentation` updates the Powered by display preference using the current revision from `get-admin-settings`. Reread the settings before retrying a revision conflict.
