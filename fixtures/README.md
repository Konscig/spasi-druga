# Fixtures

## Synthetic review fixtures

`fixtures/litter-corner-clear.png` and `fixtures/litter-corner-bowl.png` are flat-color scene illustrations created by `npm run fixtures:generate`. They contain no real pets or personal data and only exercise file upload and response structure. The visible bowl is a test contrast, not a care recommendation. Content and criteria are not expert-approved.

`fixtures/litter-corner-separate.png` is an additional flat-color synthetic scene added for the HW05 eval set: tray on the left, two bowls in a visibly separate zone on the right. It contains no personal data or metadata and supports the educational C05 `supported` case.

## Test photos

`test-photos/` contains owner-provided test photos converted from HEIC to metadata-free JPEG, with expected visual flags for the educational review preview (`README.md` and `manifest.json`). They are test data only; see `docs/evidence-base.md` for the published sources behind the flags.

## HW05 eval set

`eval-hw05/` contains the 20 synthetic review-quality examples (`examples.json`, `examples.csv`), the 28-case judge calibration set (`judge-calibration.json`) and `README.md`. The labels are educational synthetic rubrics, not veterinary rules; see `docs/harness.md` section 9.
