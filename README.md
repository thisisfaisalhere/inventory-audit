# Inventory Audit

A small static web app for auditing inventory against a master file. It is built with plain HTML, CSS, and JavaScript, so it can be hosted directly on GitHub Pages.

## What it does

- Upload a master inventory file in CSV, TSV, or TXT format.
- Pick the item ID column and expected quantity column.
- Show item titles automatically when the master file includes a `title` column.
- Skip deleted inventory rows automatically when the master file includes a `deleted` column.
- Type or scan item IDs during the audit.
- Add `+1` for repeated item IDs, or use the quantity input to add more at once.
- Finish the audit to compare counted quantities with the master file.
- Review matched, missing, extra, and mismatched items.
- Export the audit result as CSV.

## Master file format

The first row should contain headers. At minimum, include:

```csv
id,title,quantity,deleted
A100,Round jar,12,false
B200,Steel scoop,5,false
C300,Label roll,1,false
```

This matches the important export fields from the `Inventory` table: `id`, `title`, `quantity`, and `deleted`. Column names can vary because the app lets you map the item ID and quantity fields after upload.

## Deploy on GitHub Pages

1. Push this repository to GitHub.
2. Open the repository settings.
3. Go to **Pages**.
4. Set the source to **GitHub Actions**.
5. Push to `main` or `master`, or run the workflow manually.

No build command is required.
