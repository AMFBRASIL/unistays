<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project architecture
- Mobile-first TanStack Start SPA served at app.unistays.com.br (`mobile/dist/client`, fallback `/_shell.html`); build with `node node_modules/vite/bin/vite.js build`, not `npx vite` (picks the root project's Vite 5).
- Data comes from the Unistays backend (`/api/v1`, proxied by Vite in dev and nginx in prod) through `src/lib/api.ts` and `src/components/unistays/live.ts`; keep the existing layout and CSS classes when wiring screens.
- Use individual file routes for screens and share the app shell in the root; filters live in route search parameters so navigation remains coherent.
- Keep imported Guest modules in `src/components/unistays/guest`, scope their CSS to `.guest-theme`, and use `/guest` URLs with non-nested leaf routes; this preserves Manager screens and avoids route/style collisions.
- The profile comes from the authenticated session: staff JWT (`/auth/login`) opens Manager, guest JWT (`/guests/login`) opens Guest, and visitors use `X-Visitor-Token`; authorization is always enforced by the backend.
