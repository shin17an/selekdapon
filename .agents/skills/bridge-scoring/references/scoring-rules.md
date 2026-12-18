# Duplicate Bridge Scoring & Tournament Reference (WBF / GABSI Standard)

Authoritative reference for Contract / Duplicate Bridge scoring calculations, conversions, and tournament movements.

---

## 1. Board Dealer & Vulnerability Cycle (16-Board Standard)

Dealer rotates clockwise every board: `N -> E -> S -> W`.
Vulnerability repeats in a 16-board cycle. For any board $b \ge 1$, let $k = ((b - 1) \bmod 16) + 1$.

| $k$ (Boards 1–16) | Boards 17–32 | Boards 33–48 | Dealer | Vulnerability |
| :---: | :---: | :---: | :---: | :--- |
| 1 | 17 | 33 | N | None (Love All) |
| 2 | 18 | 34 | E | NS |
| 3 | 19 | 35 | S | EW |
| 4 | 20 | 36 | W | Both (Game All) |
| 5 | 21 | 37 | N | NS |
| 6 | 22 | 38 | E | EW |
| 7 | 23 | 39 | S | Both |
| 8 | 24 | 40 | W | None |
| 9 | 25 | 41 | N | EW |
| 10 | 26 | 42 | E | Both |
| 11 | 27 | 43 | S | None |
| 12 | 28 | 44 | W | NS |
| 13 | 29 | 45 | N | Both |
| 14 | 30 | 46 | E | None |
| 15 | 31 | 47 | S | NS |
| 16 | 32 | 48 | W | EW |

Quick formula for index $i = (b - 1) \bmod 16$:
- **Dealer**: `["N", "E", "S", "W"][i % 4]`
- **Vulnerability**: `["None", "NS", "EW", "Both"][((i % 4) + (i // 4)) % 4]`

---

## 2. Duplicate Bridge Contract Raw Score

Let:
- `level` $\in \{1..7\}$ (contracted tricks $= 6 + \text{level}$)
- `strain` $\in \{\text{C}, \text{D}, \text{H}, \text{S}, \text{NT}\}$
- `doubled` $\in \{0 \text{ (undoubled)}, 1 \text{ (X)}, 2 \text{ (XX)}\}$
- `vul` $\in \{\text{False (NV)}, \text{True (Vul)}\}$
- `tricks_made` $\in \{0..13\}$
- `Passed Out` (all four players pass): score $= 0$.

### 2.1 Contract Made (`tricks_made >= 6 + level`)

Let `overtricks = tricks_made - (6 + level)`.

1. **Base Trick Score (Contracted Tricks Only)**
   - Minor (`C`, `D`): $20 \times \text{level}$
   - Major (`H`, `S`): $30 \times \text{level}$
   - No Trump (`NT`): $40 + 30 \times (\text{level} - 1)$
   - Apply doubling multiplier:
     - Undoubled: $\times 1$
     - Doubled (`X`): $\times 2$
     - Redoubled (`XX`): $\times 4$
   - Call this `trick_points`.

2. **Partscore / Game Bonus**
   - If `trick_points < 100`: **Partscore bonus** $= +50$
   - If `trick_points >= 100`: **Game bonus** $= +300$ (NV) or $+500$ (Vul)

3. **Slam Bonus** (based strictly on contracted `level`, NOT tricks made)
   - Small Slam (`level == 6`): $+500$ (NV) or $+750$ (Vul)
   - Grand Slam (`level == 7`): $+1000$ (NV) or $+1500$ (Vul)

4. **Insult Bonus (Making Doubled / Redoubled Contract)**
   - Undoubled: $0$
   - Doubled (`X`): $+50$
   - Redoubled (`XX`): $+100$

5. **Overtrick Points**
   - Undoubled:
     - Minor (`C`, `D`): $20 \times \text{overtricks}$
     - Major / NT (`H`, `S`, `NT`): $30 \times \text{overtricks}$
   - Doubled (`X`):
     - NV: $100 \times \text{overtricks}$
     - Vul: $200 \times \text{overtricks}$
   - Redoubled (`XX`):
     - NV: $200 \times \text{overtricks}$
     - Vul: $400 \times \text{overtricks}$

$$\text{Declarer Score} = \text{trick\_points} + \text{game\_or\_partscore\_bonus} + \text{slam\_bonus} + \text{insult\_bonus} + \text{overtrick\_points}$$

### 2.2 Contract Defeated (`tricks_made < 6 + level`)

Let $u = (6 + \text{level}) - \text{tricks\_made}$ (number of undertricks, $u \ge 1$).
Declarer's score is negative (defenders receive the positive equivalent).

| Condition | 1st Undertrick | 2nd & 3rd Undertrick (each) | 4th+ Undertrick (each) |
| :--- | :---: | :---: | :---: |
| Undoubled, NV | $-50$ | $-50$ | $-50$ |
| Undoubled, Vul | $-100$ | $-100$ | $-100$ |
| Doubled (`X`), NV | $-100$ | $-200$ | $-300$ |
| Doubled (`X`), Vul | $-200$ | $-300$ | $-300$ |
| Redoubled (`XX`), NV | $-200$ | $-400$ | $-600$ |
| Redoubled (`XX`), Vul | $-400$ | $-600$ | $-600$ |

Quick check values for **Doubled NV**: down 1 = `-100`, down 2 = `-300`, down 3 = `-500`, down 4 = `-800`, down 5 = `-1100`.
Quick check values for **Doubled Vul**: down 1 = `-200`, down 2 = `-500`, down 3 = `-800`, down 4 = `-1100`.

### 2.3 Perspective Sign Convention
- All table comparisons are normalized to **NS score** (`ns_score`).
- If Declarer is `N` or `S`: `ns_score = +declarer_score`.
- If Declarer is `E` or `W`: `ns_score = -declarer_score`.

---

## 3. Official WBF IMP Conversion Table

Given a signed raw point difference $d = \text{Score}_A - \text{Score}_B$, look up $|d|$ in the table below and apply $\text{sign}(d)$:

| $|d|$ (Point Diff) | IMP | $|d|$ (Point Diff) | IMP | $|d|$ (Point Diff) | IMP |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 0 – 10 | 0 | 370 – 420 | 9 | 1750 – 1990 | 18 |
| 20 – 40 | 1 | 430 – 490 | 10 | 2000 – 2240 | 19 |
| 50 – 80 | 2 | 500 – 590 | 11 | 2250 – 2490 | 20 |
| 90 – 120 | 3 | 600 – 740 | 12 | 2500 – 2990 | 21 |
| 130 – 160 | 4 | 750 – 890 | 13 | 3000 – 3490 | 22 |
| 170 – 210 | 5 | 900 – 1090 | 14 | 3500 – 3990 | 23 |
| 220 – 260 | 6 | 1100 – 1290 | 15 | $\ge 4000$ | 24 |
| 270 – 310 | 7 | 1300 – 1490 | 16 | | |
| 320 – 360 | 8 | 1500 – 1740 | 17 | | |

**Team Match Board Comparison (2 Tables: Open Room & Closed Room):**
- Team A plays NS in Open Room (`ns_open`) and EW in Closed Room (`-ns_closed`).
- Team A net raw difference on the board: `diff_A = ns_open - ns_closed`.
- Team A board IMPs: `diff_to_imp(diff_A)`; Team B board IMPs: `-diff_to_imp(diff_A)`.

---

## 4. Official WBF 20–0 Continuous Victory Point (VP) Scale

Adopted by the World Bridge Federation (2013) and GABSI for team events.

Let:
- $B$ = number of boards played in the match
- $M = |\text{IMP}_A - \text{IMP}_B|$ = absolute IMP margin
- $\tau = \frac{\sqrt{5} - 1}{2} \approx 0.6180339887498949$ (golden ratio conjugate)
- $V_0 = 15\sqrt{B}$ (maximum IMP threshold for a 20.00–0.00 blitz)

$$\text{VP}_{\text{winner}} = \min\left(20.00, \; 10 + 10 \cdot \frac{1 - \tau^{\frac{3M}{V_0}}}{1 - \tau^3}\right)$$

Note the algebraic simplification: since $\frac{3M}{V_0} = \frac{M}{5\sqrt{B}}$ and $1 - \tau^3 = 2(1 - \tau)$, this is identically:

$$\text{VP}_{\text{winner}} = \min\left(20.00, \; 10 + 5 \cdot \frac{1 - \tau^{M / (5\sqrt{B})}}{1 - \tau}\right)$$

- Round $\text{VP}_{\text{winner}}$ to 2 decimal places (`round half up`).
- $\text{VP}_{\text{loser}} = 20.00 - \text{VP}_{\text{winner}}$.
- For $M = 0$: both teams receive `10.00` VP.

### 4.1 WBF 20–0 Continuous VP Reference (6 Boards & 8 Boards)

Useful for short-match Round Robins (e.g., Seleksi PON 6-board and 8-board rounds):

| IMP Margin | 6 Boards ($V_0 \approx 36.74$) | 8 Boards ($V_0 \approx 42.43$) | 16 Boards ($V_0 = 60.00$) |
| :---: | :---: | :---: | :---: |
| 0 | 10.00 – 10.00 | 10.00 – 10.00 | 10.00 – 10.00 |
| 1 | 10.50 – 9.50 | 10.44 – 9.56 | 10.31 – 9.69 |
| 2 | 10.99 – 9.01 | 10.86 – 9.14 | 10.61 – 9.39 |
| 3 | 11.46 – 8.54 | 11.27 – 8.73 | 10.91 – 9.09 |
| 4 | 11.90 – 8.10 | 11.67 – 8.33 | 11.20 – 8.80 |
| 5 | 12.33 – 7.67 | 12.05 – 7.95 | 11.48 – 8.52 |
| 6 | 12.75 – 7.25 | 12.42 – 7.58 | 11.76 – 8.24 |
| 8 | 13.53 – 6.47 | 13.12 – 6.88 | 12.29 – 7.71 |
| 10 | 14.25 – 5.75 | 13.78 – 6.22 | 12.80 – 7.20 |
| 15 | 15.83 – 4.17 | 15.23 – 4.77 | 13.97 – 6.03 |
| 20 | 17.12 – 2.88 | 16.46 – 3.54 | 15.00 – 5.00 |
| 25 | 18.19 – 1.81 | 17.50 – 2.50 | 15.92 – 4.08 |
| 30 | 19.06 – 0.94 | 18.37 – 1.63 | 16.73 – 3.27 |
| 37 | 20.00 – 0.00 | 19.37 – 0.63 | 17.72 – 2.28 |
| 43 | 20.00 – 0.00 | 20.00 – 0.00 | 18.44 – 1.56 |
| 60 | 20.00 – 0.00 | 20.00 – 0.00 | 20.00 – 0.00 |

### 4.2 WBF Discrete 20–0 VP Scale
Derived directly from the continuous scale by rounding $\text{VP}_{\text{winner}}$ to the nearest integer (or half-integer where specified by conditions of contest), with $\text{VP}_{\text{loser}} = 20 - \text{VP}_{\text{winner}}$. Always verify local Conditions of Contest (CoC) for whether Continuous (2 decimals) or Discrete (integer) VP applies.

### 4.3 Bye & Split-Tie Rules (WBF / GABSI)
- **Bye in Teams**: Standard WBF rule awards the team with a Bye the **maximum** of:
  1. `12.00` VP,
  2. The team's own average VP in all other matches played in that stage, or
  3. `20.00 - (average VP of all opponents played)` (in some national CoCs, simply fixed `12.00` VP or average VP — confirm CoC).
- **Standard Tie-Breaker Order (Teams Round Robin)**:
  1. Total VP (after penalties/carryover)
  2. Head-to-head result (VP between tied teams, then IMPs between tied teams)
  3. Total Net IMPs (or IMP Quotient $= \text{IMPs Won} / \text{IMPs Lost}$)
  4. Most wins (or highest single-match VP, per CoC)

---

## 5. Pairs & Individual Scoring Systems

### 5.1 Matchpoints (MP)
For a board played $N$ times (scoring from NS perspective):
- **Standard (2-1-0 scale)**: Each pair gets `2` MP for every lower score beaten and `1` MP for every tied score. Max MP on the board $= 2(N - 1)$.
  - Equivalent 1-0.5-0 scale divides by 2; percentage is identical:
  $$\text{MP\%}_{\text{NS}} = \frac{\text{MP}_{\text{NS}}}{2(N - 1)} \times 100\%, \quad \text{MP\%}_{\text{EW}} = 100\% - \text{MP\%}_{\text{NS}}$$
- **Neuberg Adjustment** (when a board is played $M < N$ times due to a sit-out or artificial adjusted score):
  $$\text{MP}_{\text{adj}} = \frac{N}{M}(\text{MP}_{\text{raw}} + 1) - 1 \quad (\text{on 2-1-0 scale})$$
  (Or on 1-0.5-0 scale: $\frac{N}{M}(\text{MP}_{\text{raw}} + 0.5) - 0.5$.)

### 5.2 Butler IMP Scoring (Datum)
1. Collect all $N$ valid NS scores on the board.
2. **Trim extremes** (standard WBF/GABSI Butler):
   - If $N \ge 5$ (some CoCs use $N \ge 6$ or drop top/bottom 10% for large fields): drop the single highest and single lowest NS scores.
   - If $N < 5$: keep all scores (confirm CoC).
3. Compute arithmetic mean of remaining scores and **round to the nearest 10** (e.g. `425 -> 430`, `-425 -> -430` or standard half-to-10 per CoC; check `round_to_10`). This is the **Datum**.
4. For each pair:
   - $\text{Butler IMP}_{\text{NS}} = \text{diff\_to\_imp}(\text{ns\_score} - \text{datum})$
   - $\text{Butler IMP}_{\text{EW}} = -\text{Butler IMP}_{\text{NS}}$

### 5.3 Cross-IMP (IMPs Across the Field / IAF)
For a board played at $N$ tables ($N \ge 2$):
- Compare each NS score $s_i$ directly against every other NS score $s_j$ ($j \ne i$):
  $$\text{Total Cross-IMP}_i = \sum_{j \ne i} \text{diff\_to\_imp}(s_i - s_j)$$
- **Average Cross-IMP** (standard when boards may have different table counts):
  $$\text{Avg Cross-IMP}_i = \frac{\text{Total Cross-IMP}_i}{N - 1}$$
- $\text{EW Cross-IMP}_i = -\text{NS Cross-IMP}_i$.
- Can be aggregated directly in IMPs or converted per round to VP (often used in **Pair Trials / Seleksi Pasangan**).

### 5.4 Artificial Adjusted Scores (Law 12C2)
When a board cannot be played or no result can be obtained:
- **Ave+** (`A+`): at least 60% of MP (or `+3` IMPs in Teams / Butler).
- **Ave=** (`A=`): 50% of MP (or `0` IMPs).
- **Ave-** (`A-`): at most 40% of MP (or `-3` IMPs).
- Note: Under WBF Law 12C2(a), `Ave+` is `max(60%, session_average%)` and `Ave-` is `min(40%, session_average%)`.

---

## 6. Tournament Movements & Schedules

### 6.1 Round Robin (Berger Table)
Used for Teams or Howell Pairs where every participant plays every other participant once (1 RR) or twice (2 RR).
- For $N$ participants (if $N$ is odd, add a dummy `BYE` to make $N' = N + 1$ even):
  - Total rounds per RR $= N' - 1$.
  - Fix participant $N'$ at one position; rotate participants $1 \dots (N' - 1)$ cyclically each round.
  - Matches per round $= N' / 2$.
- **Double Round Robin (2 RR)**:
  - Repeat the schedule for RR2 with reversed seating/home-away (`NS <-> EW` or `Open <-> Closed` seating privilege).
  - Example from PON Selection schedules:
    - 14 teams/pairs $\rightarrow$ 13 rounds per RR $\times 2 = 26$ rounds (@ 6 boards = 156 boards).
    - 10 teams/pairs $\rightarrow$ 9 rounds per RR $\times 2 = 18$ rounds (@ 8 boards = 144 boards).

### 6.2 Pairs Movements
- **Mitchell Movement**: NS pairs stay stationary, EW pairs move up tables, boards move down tables. Yields separate NS and EW winners (unless Arrow-Switched in final rounds).
- **Howell Movement**: All pairs compete in a single field and play against (almost) every other pair; yields a single overall ranking.
- **Barometer / Swiss Pairs**: All tables play the same boards simultaneously each round; pairings in round $r+1$ are matched by current standings (Swiss) or pre-scheduled (Round Robin Barometer).

---

## 7. Common Bridge File Formats
- **PBN (Portable Bridge Notation)**: Standard archival format (`[Event]`, `[Board]`, `[Dealer]`, `[Vulnerable]`, `[Deal]`, `[Contract]`, `[Declarer]`, `[Result]`, `[Score]`).
- **LIN (Bridge Base Online)**: Compact single-line format (`qx|`, `md|`, `sv|`, `mb|`, `pc|`).
- **USEBIO (XML)**: Standard XML exchange format used by BridgeMate / ScoreBridge / EBU / WBF scoring software.
