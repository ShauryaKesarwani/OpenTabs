# Synthetic retrieval

Run `npm ci`, provide Playwright 1.59.1 on NODE_PATH with its Chromium installed, then run `node scripts/retrieval.mjs`. The script bundles the real document library into a routed localhost page and grows a fresh IndexedDB library. It measures incremental save, list and sharing/index time, then awaits each documentExcerpts call including IndexedDB and ranking. No provider is involved.

Chromium 147.0.7727.0 headless, Linux arm64 Neoverse-N1, Node 24.19.0. One local run in milliseconds, nearest-rank percentiles.

| Documents | Incremental import | Hit@3 | Correct citations | p50 | p95 |
|---|---:|---:|---:|---:|---:|
|12|105.2|60/60|180/180|11.2|20.7|
|100|754.7|60/60|180/180|42.0|158.0|
|500|3424.0|60/60|180/180|150.6|324.4|

Six candidate resumes each have a distinct subject. The other documents are career newsletters mentioning the same subjects and internships. Two query templates per subject repeat five times. Hit@3 counts queries whose first three excerpts include the one expected resume. Citation accuracy independently checks filename, chunk number and exact first chunk text against the corpus for every result, including distractors. Only first chunks contain query terms. The two extra results are often distractors. This measures lexical matches, not paraphrases, and shared-host timings vary.
