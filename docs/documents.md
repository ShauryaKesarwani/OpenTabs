# Document library

The assistant opens an extension-owned page for file selection. Web pages and model tools cannot enumerate the library. Original bytes never enter model context. Text sharing is per document, off by default, and includes the filename of matching sources. A provider may retain previously shared excerpts even after local deletion.

`src/documents/` uses [idb](https://github.com/jakearchibald/idb) and IndexedDB. The library has separate stores for metadata, source copies or references, text chunks and an opt-in multi-entry keyword index. Reads use the document ID; text queries consult the index before loading candidate passages. Deletion removes all four records in one transaction. This is profile storage, not a backup or an encrypted vault. Removing the extension or clearing its data can erase the library.

[PDF.js](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html) is loaded on demand with a bundled worker. Extraction reads text, not layout or scanned images. Review dates, names and columns before relying on a passage. Text-only storage normalizes whitespace and keeps metadata but no original bytes.

The [file picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker) is optional. A supporting browser can [store the handle in IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API). Permissions can lapse. Reselection checks the name, size and SHA-256 digest. A path string cannot grant access to the filesystem.

The extension captures eligible top-level file inputs when the user opens Documents or the assistant requests a file picker. The chat picker requires a uniquely matching label and lists saved copies locally. The options page also supports references. Only after **Attach once** does the options tab or background executor send bytes to the destination content script. It rechecks the ticket, URL, input identity, label, form, accepted types and emptiness, assigns a `FileList`, dispatches input/change and checks the selection. No retry on ambiguous results. Custom widgets, cross-origin forms and trusted-gesture requirements may need manual selection.

Tested using Chromium 147 and a generated PDF with a local mock provider. With Playwright on `NODE_PATH` and `CHROMIUM_BIN` set, `node tests/documents.chromium.mjs` exercises reference changes, copy retrieval, chunk limits, opt-in search, revocation and deletion.
