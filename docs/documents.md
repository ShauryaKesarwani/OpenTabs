# Document library

The assistant opens an extension-owned page for file selection. Web pages and model tools cannot enumerate the library. Original bytes never enter model context. Text sharing is per document, off by default, and includes the filename of matching sources. A provider may retain previously shared excerpts even after local deletion.

`src/documents/` uses [idb](https://github.com/jakearchibald/idb) and IndexedDB. The library has separate stores for metadata, source copies or references, text chunks and an opt-in multi-entry keyword index. Reads use the document ID; text queries consult the index before loading candidate passages. Deletion removes all four records in one transaction. Removing the extension or clearing its data can erase the library. Keep a separate backup for recovery.

[PDF.js](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html) is loaded on demand with a bundled worker. Extraction reads text, not layout or scanned images. Review dates, names and columns before relying on a passage. Text-only storage normalizes whitespace and keeps metadata but no original bytes.

The [file picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker) is optional. A supporting browser can [store the handle in IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API). Permissions can lapse. Reselection checks the name, size and SHA-256 digest. A path string cannot grant access to the filesystem.

The extension captures eligible top-level file inputs when the user opens Documents or the assistant requests a file picker. The chat picker requires a uniquely matching label and lists saved copies locally. The options page also supports references. Only after **Attach once** does the options tab or background executor send bytes to the destination content script. It rechecks the ticket, URL, input identity, label, form, accepted types and emptiness, assigns a `FileList`, dispatches input/change and checks the selection. No retry on ambiguous results. Custom widgets, cross-origin forms and trusted-gesture requirements may need manual selection.

Tested using Chromium 147 and a generated PDF with a local mock provider. With Playwright on `NODE_PATH` and `CHROMIUM_BIN` set, `node tests/documents.chromium.mjs` exercises reference changes, copy retrieval, chunk limits, opt-in search, revocation and deletion.


## Backup and recovery

Use **Library backup and recovery** under **Settings → Documents**. Saved originals and extracted text are displayed as payload sizes. The separate browser estimate includes other extension storage and browser overhead. Some browsers do not provide a quota estimate.

1. Choose **Download library backup** and keep the `.opentabs` file somewhere private. It contains the saved copies, extracted text, filenames and reference details, including any location notes. The file is unencrypted.
2. In the destination profile, choose **Choose backup to restore**, review the counts and choose **Restore documents**. Every entry is validated before the library is written in one transaction. Failed restores can be retried after storage is freed.
3. Choose **Reselect and verify** for a restored reference, or reselect its original in the attachment picker. Keep the original files separately. Verification checks the exact filename, size and fingerprint. Import a moved or edited file as a new entry if it no longer matches.
4. Use **Clear library** to remove all document entries, copies, reference links, saved text and search data after confirmation. Keep a backup first if you may need the library again.

Recovery merges into the current library. An entry is identical when the filename, file size and type, SHA-256 digest, storage mode, reference note (if any) and saved text match. Timestamp differences alone do not create a version. Identical entries are skipped within the archive and against the destination library. Changed files under the same name and different saved variants are kept separately. Restored entries get fresh IDs and start private. Provider settings and credentials, attachment approvals, sharing flags, browser handles, search indexes and reviewed USERINFO fields are outside the backup format. To recover reviewed résumé fields, review the source again through the regular résumé import.

### Backup format v1

The file starts with UTF-8 `OPENTABS-DOCUMENTS\n`, then the version and record count as unsigned big-endian 32-bit integers. Each record starts with a 32-bit metadata length and that many bytes of UTF-8 JSON. Metadata contains the name, size, MIME type, added time, digest and storage mode. A copy record adds the original modification time and optional extracted text chunks, followed by exactly `size` raw file bytes. Text-only records hold the extracted chunks. References hold the optional location note. Date values are epoch milliseconds. The reader rejects unknown versions, malformed fields, truncated or trailing data, and copy bytes that fail validation or disagree with the recorded fingerprint. It limits metadata to 2 MiB per record and uses the library's 20 MiB per-file and 200,000-character text limits.

### Local verification

With Playwright on `NODE_PATH` and its browser binaries installed, run these using temporary profiles and synthetic documents:

```sh
GOMAXPROCS=2 RAYON_NUM_THREADS=2 node tests/documents-backup.browser.mjs chromium
GOMAXPROCS=2 RAYON_NUM_THREADS=2 node tests/documents-backup.browser.mjs firefox
GOMAXPROCS=2 RAYON_NUM_THREADS=2 npm run build
node tests/documents-backup-ui.chromium.mjs
```

The storage tests passed in Chromium 147.0.7727.0 and Firefox 148.0.2. They exercise preview and round trips, invalid archives, atomic rollback with a simulated quota write failure, duplicate and concurrent restores, retained versions, private restored records, reference verification and clearing. The Chromium 147.0.7727.0 extension test downloads and imports a backup in separate browser profiles and verifies the recovery controls and provider settings isolation. Restore holds the validated files until application or cancellation. Actual disk exhaustion, large-library recovery and the Firefox native Settings import picker still need runtime coverage.
