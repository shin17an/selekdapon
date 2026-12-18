---
name: bridge-scoring
description: >-
  Authoritative Contract and Duplicate Bridge scoring, tournament rules, and
  computation toolkit (WBF / GABSI standards). Use when building, auditing, or
  running bridge scorers, calculating contract raw scores, board dealer and
  vulnerability cycles, WBF IMP conversions, 20-0 Continuous/Discrete Victory
  Point (VP) scales, Matchpoints (with Neuberg adjustment), Butler IMP,
  Cross-IMP, Round Robin (Berger Table) / Double Round Robin schedules, or
  PON/GABSI bridge tournament systems.
---

# Bridge Scoring Skill (WBF / GABSI)

Use this skill whenever designing, implementing, verifying, or operating
Contract / Duplicate Bridge scoring calculations and tournament schedules.

## Core Resources

- **Full Rules & Formulas**: Read [scoring-rules.md](./references/scoring-rules.md)
  before implementing or auditing any scoring formula, tie-breaker, artificial
  adjusted score, or movement logic.
- **Executable Reference Engine**: Run or import
  [bridge_scorer.py](./scripts/bridge_scorer.py) to compute or cross-check
  scores instead of doing bridge arithmetic by hand.

## Workflow

1. **Confirm Format & Conditions of Contest (CoC)** before writing scoring logic:
   - Event type: **Teams** (Head-to-Head IMP $\rightarrow$ VP), **Pairs**
     (Matchpoints, Butler IMP, Cross-IMP, or Barometer Pairs), or **Individual**.
   - VP scale: **WBF 20–0 Continuous** (2 decimals, standard WBF/GABSI) vs.
     **Discrete** integer VP, and exact board count per round $B$ (e.g., 6, 8,
     10, 12, 14, or 16 boards).
   - Special rules: Butler extreme-trimming rule (e.g., drop high/low when
     $N \ge 5$), Bye VP rule, carryover, penalties, and tie-breaker order.
2. **Always Normalize Scores to NS Perspective**:
   - Store and compare every board result as `ns_score` (`+` for NS declarer
     making / EW defeated, `-` for EW declarer making / NS defeated, `0` for
     Passed Out).
   - Derive vulnerability strictly from the 16-board repeating cycle
     (`board_info(board_num)`), never hardcode per-session tables without
     modulo-16 wrapping.
3. **Verify Every Scoring Implementation Against the Reference Script**:
   - Run the built-in self-test suite:
     ```bash
     python .agents/skills/bridge-scoring/scripts/bridge_scorer.py self-test
     ```
   - Spot-check calculations via CLI:
     - Board dealer/vul: `python .agents/skills/bridge-scoring/scripts/bridge_scorer.py board 24`
     - Contract raw score (NS): `python .agents/skills/bridge-scoring/scripts/bridge_scorer.py raw 2 S 4S 10`
     - Point diff to IMP: `python .agents/skills/bridge-scoring/scripts/bridge_scorer.py imp 470`
     - IMP diff to WBF 20–0 VP: `python .agents/skills/bridge-scoring/scripts/bridge_scorer.py vp 15 6`
     - Matchpoints: `python .agents/skills/bridge-scoring/scripts/bridge_scorer.py mp 420,420,450,-50`
     - Butler IMP: `python .agents/skills/bridge-scoring/scripts/bridge_scorer.py butler -50,420,420,450,620`
     - Cross-IMP: `python .agents/skills/bridge-scoring/scripts/bridge_scorer.py cross-imp 420,420,-50`
     - Round Robin schedule: `python .agents/skills/bridge-scoring/scripts/bridge_scorer.py rr 14 --double`

## Critical Pitfalls to Avoid

- **Doubled Partscore Becoming Game**: `2H X` making (`60 * 2 = 120 >= 100`)
  earns the **Game bonus** (`300`/`500`) + `50` insult bonus, NOT partscore
  bonus. Always check `trick_points >= 100` *after* applying the doubling
  multiplier (`x2` / `x4`), excluding overtricks.
- **Slam Bonus Depends Only on Contracted Level**: Bidding `4S` and making 12
  tricks pays overtricks only—no Small Slam bonus.
- **Doubled Non-Vulnerable Undertricks Are Non-Linear**: `-100`, `-300`,
  `-500`, `-800`, `-1100` (1st = `100`, 2nd & 3rd = `200` each, 4th+ = `300`
  each). Do not use a flat multiplier.
- **WBF Continuous VP Exponent Scaling**: The blitz cap scales with the
  **square root** of boards ($V_0 = 15\sqrt{B}$), NOT linearly with $B$.
  Verify: for $B=16$, 20 IMPs = `15.00` VP and 60 IMPs = `20.00` VP; for
  $B=6$, 10 IMPs = `14.25` VP and 37 IMPs = `20.00` VP; for $B=8$, 10 IMPs =
  `13.78` VP and 43 IMPs = `20.00` VP.
- **Floating-Point Rounding**: Use round-half-up (away from zero) to 2 decimal
  places for VP and ensure `vp_a + vp_b == 20.00` exactly (compute
  `vp_loser = 20.00 - vp_winner`).
- **Schedule / Board Numbering Sanity Checks**: When importing tournament
  schedules (e.g., spreadsheets or images), check for typo ranges such as
  `18-24` (7 boards instead of `19-24` = 6 boards) before generating board
  assignments.
