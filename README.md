# matinee-web

The web interface of [Matinee](https://github.com/getmatinee/matinee). Next.js app served by its own Node process on port 3000, talking to the [matinee-server](https://github.com/getmatinee/matinee-server) API on port 8080.

## Building and running

Requirements: Node 24.x and npm 11 or newer (the engines field pins `node >=24 <25` and `npm >=11`).

To develop against a running API, install the dependencies and start the dev server on port 3000:

```
npm ci
npm run dev
```

To build and run the production server:

1. Install the dependencies:

   ```
   npm ci
   ```

2. Build the standalone output. The `prebuild` step compares the locale catalogs with a matinee-translations checkout beside this one, when there is one, and prepares the background images with sharp:

   ```
   npm run build
   ```

3. Lay the server out in a directory outside the checkout, here `/srv/matinee-web`. The script copies the standalone output together with the static assets and public files that Next leaves out of it. The container image and the native packages use the same script:

   ```
   sh scripts/install-standalone.sh /srv/matinee-web
   ```

4. Start the server, which listens on port 3000:

   ```
   node /srv/matinee-web/server.js
   ```

Two build targets share this codebase:

- The default standalone server used by the container image and the native packages.
- `npm run build:mobile` produces a fully static export (`out-build/`) that the Capacitor phone apps in [matinee-mobile](https://github.com/getmatinee/matinee-mobile) bundle. Those apps are archived, and the native apps in [matinee-clients](https://github.com/getmatinee/matinee-clients) replace them without using this export.

## API discovery

`NEXT_PUBLIC_API_URL` is baked at build time and deliberately left empty by default: served on port 3000 the browser talks to the same host on port 8080, on any other port (reverse proxy) it uses same-origin `/api`. Only an API on a different host needs the build argument and a rebuild. The same value pins the host the standalone image optimizer accepts artwork from, so a build without it allows `localhost:8080` only.

## Container image

The `Containerfile` builds and runs the standalone server on port 3000. Pass `--build-arg NEXT_PUBLIC_API_URL=...` only for an API on a different host:

```
podman build -t matinee-frontend .
```

Each release is published as `docker.io/getmatinee/matinee-web` and `ghcr.io/getmatinee/matinee-web`, tagged with its version and `latest`. A merge to `main` publishes the tag `edge` for testing. Deployment lives in [matinee-container](https://github.com/getmatinee/matinee-container), whose Compose files and quadlets pull the release image, and whose `docker-compose.build.yml` builds this one from source instead.

## Theme system

`app/themes.css` holds one palette per theme as `--c-*` custom properties, and `app/globals.css` maps the Tailwind color tokens onto them with `@theme inline`. Each theme block is the only place its colors are defined, so there is no duplicated default block and no per-token light override. Coffee dark is the default palette on `:root`. Under the light theme the same palette is forced onto every element carrying the `.theme-dark` class, which keeps islands such as the login screen and the video player coffee-dark while the app around them is cream. Under the Classic theme those islands inherit the classic palette and stay blue.

Two tokens are aliases rather than fixed colors. `--color-white` is the theme ink and flips between themes, so `text-white/60` renders as dark ink on the light theme. `--color-black` is the theme's fixed dark scrim and does not flip. The muted ink steps `text-white/40`, `/50` and `/60` read an opaque per-theme token because a translucent ink on the cream background falls below a 4.5:1 contrast ratio.

The app uses one typeface, Source Sans 3 (`--font-sans`), vendored under `app/fonts` and loaded through `next/font/local`. The titles of detail, library and collection pages come from `HeroTitle` and `DisplayTitle` in `components/ui/Typography.tsx`. Every muted text uses one of the `hint`, `caption` and `body-secondary` utilities from `app/globals.css`, and radii come from the `rounded-control`, `rounded-card` and `rounded-dialog` tokens. Lists are divided rows and groups are sections, not bordered cards, and a status word is toned text, not a pill. `scripts/check-ui.mjs` fails `npm run lint` when a class string hand-writes one of those roles, a boxed card, a pill, an uppercase tracked label, a field or a raw radius, and `font-mono` is allowed only in the files that show code, paths and ids. The group headings in the sidebar and the popovers use the `group-label` utility.

## Overlay stacking

Overlays use the plain `z-*` utilities on this scale. Nested dialogs share the overlay layer and stack by portal append order.

| z-index | Layer |
|---------|-------|
| 30 | Offline banner, below the header so its dropdowns open above the banner |
| 40 | Page chrome: TopBar and MusicPlayerBar |
| 50 | Overlays: Dialog, NowPlayingView, the mobile navigation drawer and the desktop sidebar, which floats over the page at 50 while unpinned |
| 60 | Menus and popovers that must paint above an open dialog |
| 100 | Video player, above everything except toasts |

The `<main>` element in `AppShell` is positioned without a z-index on purpose. A stacking context there would trap every page-child modal at z-50 below the z-40 header.

## Development

CI runs these checks, and a change must pass them:

```
npm run lint
npm run typecheck
npm run lint:dead
npm test
npm run build:mobile
```

`npm run lint` runs the comment, locale and UI checkers before ESLint, `npm run typecheck` runs the TypeScript compiler without emitting, and `npm run lint:dead` runs knip for unused files and exports. CI builds the static export, while `npm run build` builds the standalone server that the container image and the packages ship. The catalogs in `locales/` and the two `*.generated.ts` files in `lib/i18n/` are copies. Write a new user-facing string in all six catalogs of [matinee-translations](https://github.com/getmatinee/matinee-translations), then run `npm run sync-locales`, which reads the checkout beside this one or the one `MATINEE_TRANSLATIONS` names. Contribution rules: the main repository's [CONTRIBUTING.md](https://github.com/getmatinee/matinee/blob/main/CONTRIBUTING.md).

## Client rules worth knowing

The server contracts behind these rules are in [docs/API.md](https://github.com/getmatinee/matinee/blob/main/docs/API.md) of the main repository.

### Offline downloads

`lib/offline/downloadManager.ts` caches the detail payload and artwork of an item and then pulls each file, either straight from the server or through the prepare, status and download loop of the `/downloads` endpoints. On Android and iOS the per-file wait and transfer is handed to the app-local BackgroundDownloader plugin, so downloads survive backgrounding and screen lock, and a browser uses the in-WebView serial queue instead. Media files come first because they are what the user asked for, and the metadata tail is best-effort.

The native pipeline enqueues the whole job list at once. Its worker checks status and prepares each file when it reaches that file, so the queue advances while the WebView sleeps without reserving server renders for every pending track. Temporary overload retries within the four-hour preparation deadline. Track metadata is captured at that point, while the server is guaranteed reachable, because completion may be reconciled offline. Job contexts are looked up in the catalog's `pendingRequest` rather than kept in module state, so events that arrive after an app restart still resolve. On every launch and foreground resume the manager reconciles against the native downloader: terminal jobs the WebView missed are applied, interrupted items are re-enqueued with a Range resume of their `.part` files, and a metadata tail that was cut short is finished. A native cancel runs through the same path as a cancel from the UI, including for live events, because acknowledging a job deletes the native record and a cancel from the notification would otherwise leave the item stuck in `downloading`.

Repeated enqueue requests for the same active download share one storage ID. A different file selection or variant for that item is refused until its current download finishes.

The variant query sent with prepare, status, cancel and the final download must be byte-identical, or the client targets a cache key the server never renders. Every HTTP call in the pipeline is bounded by a timeout, and a transfer must show byte progress within a stall window, so a hung request fails the item into a retryable error instead of freezing the queue.

`lib/offline/catalog.ts` is one JSON document holding the cached API payloads, local media and artwork paths and the download status of every item. It loads into memory and persists state changes through a serialized write chain. The app-local `OfflineStorage` plugin replaces JSON documents atomically, using a synced sibling file on Android and Foundation atomic writes on iOS. A failed acknowledgement forces a disk reload before the next catalog mutation. Progress ticks arrive many times per second and only update memory, with subscriber notification coalesced to one per 300 ms, while real state transitions persist and notify immediately.

| Account lifecycle | Policy |
|---|---|
| Sign-out | Keep completed downloads private to their original server/account. Clear native playback credentials and stop the previous account's jobs while retaining partial downloads for that owner. |
| Native token | Pass the same normalized server/account tuple used by catalog and progress ownership. Reuse the app's revocable device token for car playback. JWT fallback can issue a separate token without clearing the current native owner. Late or replaced car credentials are revoked at their original server. |
| Offline sign-out | Local credentials clear immediately. An unreachable server cannot confirm remote revocation. Use the account device list to revoke a credential afterwards. |
| Unowned development data | Never assign an old catalog, job or restored queue to a new login. Downloads displays actual media/artwork storage usage and offers explicit removal of unassigned files. All account-owned paths and active native job paths are protected. |
| Corrupt catalog | Back up the damaged document as `matinee/catalog.json.corrupt`, retain structurally valid entries and replace the catalog atomically. Read errors and failed backup/replacement writes remain retryable without overwriting the source. Files no longer referenced by a valid owned entry appear as unassigned storage. |

### Playback progress

`lib/playbackProgress.ts` holds the throttled save cadence, the paused keep-alive and the retire rule the native reporters mirror. The server contract, including the `expired` and `skipped` verdicts and why a retired file drops its stragglers, is documented under Playback state in docs/API.md.

In the phone apps, the JavaScript progress queue stores a versioned document in `matinee/progress.json`, separated by normalized server URL and user UUID. Each owner retains at most 500 file reports for 30 days. Flushes keep their original credentials, persist each batch or fallback acknowledgement, and preserve newer reports added while a request is running. Permanently rejected entries are removed, while authentication, timeout, rate-limit and server failures remain queued. Unscoped reports are not adopted by a new login.

JSON writes serialize the underlying filesystem operation per path, even after the caller times out. A stalled path rejects reads and further writes until it settles. JSON replacement uses the native atomic storage plugin. Native Java/Swift progress queues also store owner scopes. Catalogs, native download jobs and restored playback queues carry server/account ownership. Each download uses a private storage ID for output paths. Native workers check the current owner before starting or restoring a job and cancel foreign work when the native session changes. Catalog updates publish after persistence, and completion acknowledgement follows the successful write. Late completions stay with the original owner. Acknowledgement failures do not abort reconciliation of other jobs and are retried on the next reconciliation. Device and process-kill validation is still required. Foreground queue sync retries from 20 seconds up to a five-minute failure backoff, and stops when the account or app lifecycle changes. The single-entry fallback does not provide the batch endpoint's timestamp conflict handling.

### Music queue

`lib/audio/queuePolicy.ts` rebuilds the play order around the track that is playing whenever the queue is reordered or shuffled. The exact object attached to the player survives into the new queue, so a reorder is never mistaken for a track switch, and a track missing from the new order is kept in front of it instead of dropped. When a track ends, `nextQueueIndex` answers null to end playback, and answering the same index means play it again, which is what repeat-one asks for and what a queue of one wraps onto. The caller must restart in place there rather than reload the track, or the player would sit on a finished track while the UI claims it plays.

### Scroll restore

`lib/useScrollRestore.ts` restores a library grid's position after a detour into a detail route. The app scrolls a custom container, the main element of AppShell, that Next's router resets in the layout phase of every navigation. Passive effects and their cleanups run after that, so the position is never read at unmount, when it is already 0, and saves are gated until a pending restore has been consumed. The stored value is the first visible item index plus the item count. The pages render that many skeletons while loading, which gives the virtualized grid its final height on the first frame, so the restore lands immediately at the right place instead of flashing the top and jumping.

### Phone apps

This section and the native paths under Offline downloads and Playback progress describe the Capacitor apps in matinee-mobile, which load this web app in a WebView. The native apps in matinee-clients use none of this code.

The native plugins are imported statically throughout `lib/native/`, because a lazy chunk import can hang silently inside the app's WebView, and the plugin JS is small. Plugin objects are native proxies that forward every property access as a plugin method call, so a function that returns one must stay synchronous. Returning it from an async function or awaiting it makes the runtime probe `.then`, which surfaces as a native error that `.then` is not implemented.

The Android back button is registered once for the lifetime of the app and never removed, outside any React lifecycle, because an effect plus a dynamic import silently never completes on real devices. The active behavior lives in a mutable handler that NativeShellProvider updates. Overlays such as the video player, dialogs and the nav drawer register on a LIFO stack that is asked first, and the app only navigates when nothing consumed the press.

`lib/native/mediaSession.ts` is the lock-screen and notification transport facade over `navigator.mediaSession`. Android music is not routed through it, since the native player owns that session. Video is, because it decodes in the WebView, so the app opens a media session of its own for exactly as long as the player modal publishes a title. Rebinding the action handlers unbinds all seven first, and pushing that gap would take the buttons off the lock screen and the head unit for a frame. React runs both halves in one task, so the push is deferred and one push per task always sees the result.

## Support the project

Matinee is free software. You can support its maintenance through [GitHub Sponsors](https://github.com/sponsors/getmatinee) or [Ko-fi](https://ko-fi.com/matinee). Building the apps from source is free of charge. The phone and tablet apps cost CHF 3 once in the Apple App Store and on Google Play, and the TV app is free of charge. See [Support the project](https://github.com/getmatinee/matinee#support-the-project).

## License

AGPL-3.0-or-later.
