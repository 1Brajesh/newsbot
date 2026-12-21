# Miami Beach & Miami local news

Static webpage for the daily Miami Beach & Miami local news digest, published with GitHub Pages.

## Files

- `index.html`, `styles.css`, `app.js` — the page (no build step).
- `data/digests.json` — the archive. Issues are sorted **newest first**.
- `tools/parse_digest.py` — converts a plain-text digest (the email body format) into one issue object:
  `python3 tools/parse_digest.py digest.txt 2026-12-22`

## Adding a new day's digest

1. Build the new issue object (by hand or with `tools/parse_digest.py`).
2. Insert it at the **start** of the `digests` array in `data/digests.json`. Do not remove earlier days.
3. Commit and push to `main`.

Each issue links as `#YYYY-MM-DD` (for example `#2026-12-21`).

## Issue format

```json
{
  "date": "2026-12-21",
  "displayDate": "Monday, December 21, 2026",
  "title": "Miami Beach & Miami local news",
  "sections": [
    { "name": "Miami Beach", "stories": [ ... ], "notes": [] },
    { "name": "City of Miami Beach press releases", "stories": [],
      "notes": [ { "text": "No new press releases since the last digest.", "linkText": "Press releases page", "url": "https://..." } ] },
    { "name": "Miami / Miami-Dade", "stories": [ ... ], "notes": [] },
    { "name": "Interesting news", "stories": [ ... ], "notes": [] }
  ],
  "sourcesNote": ["Miami Herald (...)"]
}
```

Each story: `headline`, `source`, `date`, `url`, and optionally `summary` and `badge` (`"new development"`, `"roundup"`, `"older"`).
Sections always stay in the order above; "Sources that didn't load" is shown at the bottom.
