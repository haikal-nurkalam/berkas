# Berkas — Tool Specifications

Agents should update only the section for their assigned tool unless a shared contract must change.

## Shared tool contract

Every tool must define its route, user-facing name, accepted input types, output type, local validation rules, processing behavior, progress behavior, error states, download naming, and tests.

## Merge PDF

**Slug:** `merge-pdf`  
**Input:** Two or more PDF files  
**Output:** One PDF

### Acceptance criteria

- User can add two or more PDFs.
- User can reorder files.
- User can remove a file.
- Output preserves file order.
- Output opens as a valid PDF.
- Page count is shown.
- Invalid and encrypted inputs produce readable errors.

### Suggested implementation

Use `pdf-lib`. Load each file locally, copy all pages into a new document, save to a Blob, and create a local download URL.

## Split PDF

**Slug:** `split-pdf`  
**Input:** One PDF  
**Output:** One or more PDFs, optionally ZIPped

### Acceptance criteria

- Accept page ranges such as `1-3, 5, 8-10`.
- Validate syntax and bounds.
- Support split every page.
- Preserve page order.
- Offer ZIP for multiple outputs.

## Organize PDF

**Slug:** `organize-pdf`  
**Input:** One PDF  
**Output:** One PDF

### Acceptance criteria

- Show page thumbnails.
- Reorder pages.
- Rotate a page.
- Delete a page.
- Duplicate a page.
- Export the current page order.

## Extract PDF Pages

**Slug:** `extract-pdf-pages`  
**Input:** One PDF  
**Output:** One PDF

### Acceptance criteria

- Select pages by thumbnail or range.
- Export selected pages.
- Reject an empty selection.
- Show output page count.

## Delete PDF Pages

**Slug:** `delete-pdf-pages`  
**Input:** One PDF  
**Output:** One PDF

### Acceptance criteria

- Select pages to remove.
- Prevent deleting every page.
- Preview resulting page count.
- Export a valid PDF.

## Rotate PDF

**Slug:** `rotate-pdf`  
**Input:** One PDF  
**Output:** One PDF

### Acceptance criteria

- Rotate all or selected pages.
- Support 90°, 180°, 270°.
- Preserve page content.

## Images to PDF

**Slug:** `images-to-pdf`  
**Input:** JPG, JPEG, PNG, supported WebP  
**Output:** One PDF

### Acceptance criteria

- Multiple images supported.
- Images can be reordered and removed.
- Original, A4, and Letter page sizes.
- Portrait, Landscape, and Auto orientation.
- Transparent image behavior is documented.

## PDF to Images

**Slug:** `pdf-to-images`  
**Input:** One PDF  
**Output:** JPG, PNG, or WebP images

### Acceptance criteria

- Choose output format.
- Choose page range.
- Choose scale/DPI preset.
- Show progress.
- Download one image or a ZIP.
- Warn about high memory use.

## Compress PDF

**Slug:** `compress-pdf`  
**Input:** One PDF  
**Output:** One PDF

### Acceptance criteria

- Show original and resulting size.
- Show percentage change.
- Document whether text remains selectable.
- Warn about rasterization or loss of interactive content.
- Never assume output is smaller.

## Remove PDF Metadata

**Slug:** `remove-pdf-metadata`  
**Input:** One PDF  
**Output:** One PDF

### Acceptance criteria

- Remove supported document metadata.
- Show fields found/removed where possible.
- Explain that visible content is not removed.

## Watermark PDF

**Slug:** `watermark-pdf`  
**Input:** One PDF  
**Output:** One PDF

### Acceptance criteria

- Text watermark.
- Configure text, opacity, size, color, angle, and position.
- Apply to all or selected pages.
- Preview at least one page.

## Add Page Numbers

**Slug:** `add-page-numbers`  
**Input:** One PDF  
**Output:** One PDF

### Acceptance criteria

- Choose position.
- Choose starting number.
- Apply to all or selected pages.
- Output remains valid and readable.

## PDF to Text

**Slug:** `pdf-to-text`  
**Input:** One PDF with selectable text  
**Output:** TXT

### Acceptance criteria

- Extract text per page where PDF.js supports it.
- Copy text.
- Download TXT.
- Explain that scans require OCR.

## HTML to PDF

**Slug:** `html-to-pdf`  
**Input:** Local HTML or pasted HTML, depending on implementation  
**Output:** PDF

### Acceptance criteria

- No remote rendering API.
- Document supported HTML/CSS behavior.
- Explain pagination and font limitations.

## DOCX to PDF beta

**Slug:** `docx-to-pdf`  
**Input:** DOCX  
**Output:** PDF

### Acceptance criteria

- Browser-only processing.
- Clearly labeled Beta.
- Tested document subset documented.
- Layout limitations displayed before processing.
- No silent upload fallback.

