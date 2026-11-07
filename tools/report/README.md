# Report tools (TEKNOFEST 2026 evaluation report)

Scripts used to produce the competition's written report. They are **not** needed to run ReLoop.

| Script | Output |
|---|---|
| `figures.py` | Report figures (`figures/*.png`) from the engine and the synthetic seed |
| `build_docx.py` | The evaluation report as a `.docx` (needs `python-docx`) |
| `merge_report.py` | Merges the revised report sections into one document |

Run from anywhere, e.g. `python tools/report/figures.py`; each script switches to the project root itself.
