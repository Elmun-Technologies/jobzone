# First-run photography

Full-bleed photos behind the first-run screens. All four are **Adobe Stock**
files licensed for this project (standard licence), cropped to a 3:5
portrait and lightly graded (−12 % saturation, −8 % brightness) so paper
type reads over them. Keep this table as the licence record.

| File | Screen | Adobe Stock ID |
|---|---|---|
| `onboarding_jobs.webp` | Onboarding 1 — trades, matching jobs | 395396400 |
| `onboarding_map.webp`  | Onboarding 2 — jobs near home        | 378356379 |
| `onboarding_chat.webp` | Onboarding 3 — talk to the employer  | 486003209 |
| `welcome_hero.webp`    | Welcome                              | 332688827 |

The screens grade each photo into the canvas in code (`PhotoBackdrop` in
`lib/features/onboarding/presentation/widgets/photo_backdrop.dart`); if a file
fails to decode the canvas colour shows instead of a broken-image glyph.
