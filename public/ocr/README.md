# Local OCR assets

These files are served from the site origin so scanned PDFs can be processed without a CDN request.

- `worker.min.js` from `tesseract.js@7.0.0` (Apache-2.0)
- `tesseract-core-*.wasm.js` from `tesseract.js-core@7.0.0` (Apache-2.0), LSTM builds only
- `eng.traineddata.gz` and `ind.traineddata.gz` from `@tesseract.js-data/eng` and `@tesseract.js-data/ind` `4.0.0_best_int` (Apache-2.0)

Tesseract is initialized with `cacheMethod: "none"`, so traineddata is not written to IndexedDB.
