# recroom-room-data-lookup

A web app for looking up Rec Room rooms by name, identifying their archived `.room` data files, and downloading them from configured Internet Archive sources.

## Archive scope notice

> **This lookup only includes rooms with 1,000+ visits.**
> 
> Archiving every Rec Room would require an extremely large amount of file size and disk storage. To keep the archive manageable, this project is limited to higher-visit rooms.

## Features

- **Room name search** – search Rec Room rooms by name and view matching results.
- **Room identification** – inspect room metadata, subrooms, and save records.
- **Archive file identification** — resolve each save `data_blob_key` to the Internet Archive zip that contains the `.room` file.
- **Instant download** — download the identified `.room` file directly through the site’s download endpoint, which redirects to the Internet Archive file URL.
- **Archive transparency** — shows the matched archive listing and direct download URL for each located file.
- **Build compatibility check** — pick a Rec Room build from `archive.recagain.site` and check whether a room save is likely importable (heuristic: save created on/before build date).
- **Popular compatible rooms** — for the selected build, shows popular rooms with a latest save likely compatible with that build.

## How it works

1. **Search/metadata lookup**  
   The server proxies room search and room detail requests to [Recflare Room Lookup](https://lookup.recflare.dev):
   - `/api/search?by=name&q=...`
   - `/api/rooms/:id`

2. **Save file identification**  
   Room detail responses include save records with `data_blob_key` values (e.g. `*.room`). These keys are treated as the archived room data filenames.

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
├── server.js
├── README.md
└── public/
    ├── index.html
    ├── styles.css
    └── app.js
```

## API endpoints

| Endpoint | Description |
|---|---|
| `GET /api/search?by=name&q=<query>` | Proxy room search to Recflare. |
| `GET /api/rooms/:id` | Proxy room details to Recflare. |
| `GET /api/locate?keys=<k1,k2,...>` | Locate `.room` keys in configured IA archives. |
| `GET /api/archives` | Return configured archive sources. |
| `GET /api/builds?q=<query>&limit=<n>` | List Rec Room builds from archive.recagain.site. |
| `GET /api/builds/compatible?saveCreatedAt=<iso>&limit=<n>` | List builds likely compatible with a save date. |
| `GET /api/rooms/compatible-popular?saveCreatedAt=<iso>&q=<query>&limit=<n>` | Find popular rooms with a save likely compatible with a build date. |
| `GET /download?key=<file.room>` | Resolve and redirect to the direct IA download URL. |

## Deployment

This app runs as a Node web service (it serves static files and provides API endpoints). Deploy it to a Node-compatible host such as:

- **Render** (easy default)
- **Railway**
- **Fly.io**

Typical settings:

- **Install command:** `npm install`
- **Start command:** `npm start`
- **Port:** provided by host via `PORT` env var

Static-only hosts like plain Netlify/Vercel static deployments are not ideal without refactoring the server into serverless functions.

## Credits / data sources

- Room metadata/search: [Recflare Room Lookup](https://lookup.recflare.dev)
- Room file archives: Internet Archive items provided/configured in this project

## Disclaimer

This project is an independent lookup tool for archived room data. It is not affiliated with Rec Room Inc. Availability of files depends on the configured archive sources and upstream services.