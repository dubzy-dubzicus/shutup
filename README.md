# recroom-room-data-lookup

A web app for looking up Rec Room rooms by name, identifying their archived `.room` data files, and downloading them from configured Internet Archive sources.

## Archive scope notice

> **This lookup only includes rooms with 1,000+ visits.**
> 
> Archiving every Rec Room would require an extremely large amount of file size and disk storage. To keep the archive manageable, this project is limited to higher-visit rooms.

## Features

- **Room name search** â€“ search Rec Room rooms by name and view matching results, newest first.
- **Creation-date finder** â€“ optionally pick a date to show only rooms created on or before that day. With no date, results are limited to rooms created from 2016 onward. The same cutoff hides room saves created after the selected date.
- **Room identification** â€“ inspect room metadata, subrooms, and save records.
- **Archive file identification** â€” resolve each save `data_blob_key` to the Internet Archive zip that contains the `.room` file.
- **Instant download** â€” download the identified `.room` file directly through the siteâ€™s download endpoint, which redirects to the Internet Archive file URL.
- **Archive transparency** â€” shows the matched archive listing and direct download URL for each located file.

## How it works

1. **Search and date filtering**  
   The server proxies room search requests to [Recflare Room Lookup](https://lookup.recflare.dev), then filters the returned rooms by their `created_at` value:
   - `/api/search?by=name&q=...&date=YYYY-MM-DD`
   - `/api/rooms/:id`

   Results are sorted newest first. With a date, only rooms created on or before that day are shown. With no date, only rooms created from 2016 onward are shown. Rooms with a missing or invalid creation date are excluded.

2. **Save file identification**  
   Room detail responses include save records with `data_blob_key` values (e.g. `*.room`). These keys are treated as the archived room data filenames. When a date is selected, saves created after that day are not shown.

3. **Archive resolution**  
   The server checks each key against the 16 configured Internet Archive `recroom-cdn-room-files-*` zip archives. When found, it returns:
   - archive item/zip name
   - archive listing URL (`view_archive.php`)
   - direct download URL (`/download/<item>/<zip>/<file.room>`)

4. **Instant download**  
   The frontend links to `/download?key=<file.room>`. The server resolves the file location and responds with a `302` redirect to the direct Internet Archive download URL.

## Configured Internet Archive sources

This project is configured to locate files in these archive listings:

- https://ia800904.us.archive.org/view_archive.php?archive=/13/items/recroom-cdn-room-files-1788915092376000/recroom-cdn-room-files-1788915092376000.zip
- https://ia800700.us.archive.org/view_archive.php?archive=/22/items/recroom-cdn-room-files-1788915092376001/recroom-cdn-room-files-1788915092376001.zip
- https://ia600907.us.archive.org/view_archive.php?archive=/21/items/recroom-cdn-room-files-1788915092376002/recroom-cdn-room-files-1788915092376002.zip
- https://ia801000.us.archive.org/view_archive.php?archive=/25/items/recroom-cdn-room-files-1788915092376003/recroom-cdn-room-files-1788915092376003.zip
- https://ia600100.us.archive.org/view_archive.php?archive=/28/items/recroom-cdn-room-files-1788915092376004/recroom-cdn-room-files-1788915092376004.zip
- https://ia600108.us.archive.org/view_archive.php?archive=/34/items/recroom-cdn-room-files-1788915092376005/recroom-cdn-room-files-1788915092376005.zip
- https://ia800403.us.archive.org/view_archive.php?archive=/20/items/recroom-cdn-room-files-1788915092376006/recroom-cdn-room-files-1788915092376006.zip
- https://ia600908.us.archive.org/view_archive.php?archive=/6/items/recroom-cdn-room-files-1788915092376007/recroom-cdn-room-files-1788915092376007.zip
- https://ia600809.us.archive.org/view_archive.php?archive=/14/items/recroom-cdn-room-files-1788915092376008/recroom-cdn-room-files-1788915092376008.zip
- https://ia800907.us.archive.org/view_archive.php?archive=/30/items/recroom-cdn-room-files-1788915092376009/recroom-cdn-room-files-1788915092376009.zip
- https://ia803202.us.archive.org/view_archive.php?archive=/2/items/recroom-cdn-room-files-1788915092376010/recroom-cdn-room-files-1788915092376010.zip
- https://ia801908.us.archive.org/view_archive.php?archive=/26/items/recroom-cdn-room-files-1788915092376011/recroom-cdn-room-files-1788915092376011.zip
- https://ia800805.us.archive.org/view_archive.php?archive=/25/items/recroom-cdn-room-files-1788915092376012/recroom-cdn-room-files-1788915092376012.zip
- https://ia600404.us.archive.org/view_archive.php?archive=/12/items/recroom-cdn-room-files-1788915092376013/recroom-cdn-room-files-1788915092376013.zip
- https://ia800804.us.archive.org/view_archive.php?archive=/25/items/recroom-cdn-room-files-1788915092376014/recroom-cdn-room-files-1788915092376014.zip
- https://ia801805.us.archive.org/view_archive.php?archive=/31/items/recroom-cdn-room-files-1788915092376015/recroom-cdn-room-files-1788915092376015.zip

## Getting started

### Requirements

- Node.js 18+ (Node 24 recommended)

### Install & run

```bash
npm install
npm start
```

The server starts on `http://localhost:2026` by default.

To use a different port:

```bash
PORT=3000 npm start
```

On Windows PowerShell:

```powershell
$env:PORT=3000; npm start
```

## Project structure

```text
.
├── package.json
├── server.js                 # Local Node server (serves public/ + API)
├── netlify.toml              # Netlify build/publish/functions config
├── netlify/
│   └── functions/
│       ├── api.mjs           # Netlify Function entry (routes /api/* and /download)
│       └── _shared.mjs       # Shared API handler logic
├── README.md
└── public/
    ├── index.html
    ├── styles.css
    └── app.js
```
## API endpoints

| Endpoint | Description |
|---|---|
| `GET /api/search?by=name&q=<query>&date=<YYYY-MM-DD>` | Proxy room search to Recflare and filter results by room creation date. `date` is optional. |
| `GET /api/rooms/:id` | Proxy room details to Recflare. |
| `GET /api/locate?keys=<k1,k2,...>` | Locate `.room` keys in configured IA archives. |
| `GET /api/archives` | Return configured archive sources. |
| `GET /api/room-images?name=<room name>` | Scrape recroom.network for room image URLs. |
| `GET /api/room-image-proxy?url=<image url>&name=<filename>` | Proxy an allowed Rec Room CDN image as a download. |
| `GET /download?key=<file.room>` | Resolve and redirect to the direct IA download URL. |

## Deployment

### Netlify

This project is configured for Netlify (static `public/` + Netlify Functions for the API).

- **Build command:** *(none)*
- **Publish directory:** `public`
- **Functions directory:** `netlify/functions` (configured in `netlify.toml`)

Deploy by connecting the repo in Netlify, or with the Netlify CLI:

```bash
npm install -g netlify-cli
netlify dev      # local dev (serves public/ + functions)
netlify deploy   # draft deploy
netlify deploy --prod
```

### Node host (Render / Railway / Fly.io)

The app also runs as a standalone Node web service:

- **Install command:** `npm install`
- **Start command:** `npm start`
- **Port:** provided by host via `PORT` env var (defaults to `2026`)
## Credits / data sources

- Room metadata/search: [Recflare Room Lookup](https://lookup.recflare.dev)
- Room file archives: Internet Archive items provided/configured in this project

## Disclaimer

This project is an independent lookup tool for archived room data. It is not affiliated with Rec Room Inc. Availability of files depends on the configured archive sources and upstream services.

