# NO TEEN & Little Chess — Design Lock

**Baseline date:** 2026-12-11  
**Baseline branch:** `stable-design-backup-2026-12-11`  
**Baseline commit:** `de3565680329901a6e11661defab47c1af1ac4a3`

## Locked scope

The currently deployed appearance of both games is the approved baseline. Preserve it exactly:

- Existing color schemes, backgrounds, gradients, borders, shadows, and typography.
- All game boards, board lines, point styles, pieces, player colors, and move indicators.
- Every button's label, color, shape, size, spacing, position, and behavior.
- Page layouts, navigation, cards, icons, responsive behavior, and mobile spacing.
- Existing game rules, modes, and interactions.

## Change policy

1. Do not redesign, restyle, recolor, rearrange, rename, or remove existing UI while implementing unrelated fixes or features.
2. Make only the smallest code change needed for the explicitly requested task.
3. Do not edit design-related CSS, markup, or assets unless the user specifically requests a visual change.
4. Before any approved visual change, preserve the current baseline and state exactly what visual elements will change.
5. After each change, run the production build and available tests. Check both NO TEEN and Little Chess entry points.
6. If a change causes a visual or functional regression, revert that change to the baseline before proceeding.
7. Keep the production URL and current game structure unchanged.

## Important

This file records the approved design baseline and change policy. It does not itself technically prevent a developer or deployment from changing UI code. The backup branch preserves the baseline commit for recovery.

## Explicitly approved visual exception — 2026-12-14

For Little Chess only, the user approved a Dynamic Board Layout System:
- Keep the board's fixed size, background/color, line color and line styling, and all piece colors/designs unchanged.
- Change only playable point positions/angles and the connecting paths between points between consecutive games.
- Both players in an online room must receive the same deterministic layout; repeated rooms should receive a new layout.
- Against the computer, the selected Easy / Medium / Hard level selects a layout tier as well as the existing AI strength.
- Do not change NO TEEN or any unrelated screen, feature, data, login, or deployment setting.
