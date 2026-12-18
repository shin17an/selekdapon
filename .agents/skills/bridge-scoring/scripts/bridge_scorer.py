#!/usr/bin/env python3
"""
Contract / Duplicate Bridge Scoring Engine & CLI (WBF / GABSI Standard).

Zero-dependency Python module and CLI for:
- Board dealer & vulnerability (16-board repeating cycle)
- Exact Duplicate Bridge raw score calculation
- Official WBF IMP conversion table (0..24 IMP)
- Official WBF 20-0 Continuous & Discrete VP scales (any board count)
- Pairs Matchpoints (MP & %, with optional Neuberg adjustment)
- Pairs Butler IMP (datum with extreme trimming)
- Pairs Cross-IMP (IMPs Across the Field / IAF)
- Round Robin & Double Round Robin (Berger Table) schedule generation
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from typing import Dict, List, Optional, Sequence, Tuple, Union

DEALERS = ("N", "E", "S", "W")
VULNERABILITIES = ("None", "NS", "EW", "Both")

# Official WBF IMP table: upper bound (inclusive) of |raw point diff| -> IMPs
# Thresholds: 0-10=0, 20-40=1, ..., 3500-3990=23, 4000+=24
WBF_IMP_UPPER_BOUNDS: Tuple[int, ...] = (
    10,    # 0
    40,    # 1
    80,    # 2
    120,   # 3
    160,   # 4
    210,   # 5
    260,   # 6
    310,   # 7
    360,   # 8
    420,   # 9
    490,   # 10
    590,   # 11
    740,   # 12
    890,   # 13
    1090,  # 14
    1290,  # 15
    1490,  # 16
    1740,  # 17
    1990,  # 18
    2240,  # 19
    2490,  # 20
    2990,  # 21
    3490,  # 22
    3990,  # 23
)

TAU = (math.sqrt(5.0) - 1.0) / 2.0  # Golden ratio conjugate (~0.6180339887)


def round_half_up(value: float, decimals: int = 2) -> float:
    """Round half away from zero to match standard WBF/scoring rounding."""
    factor = 10 ** decimals
    if value >= 0:
        return math.floor(value * factor + 0.5 + 1e-12) / factor
    return -math.floor(-value * factor + 0.5 + 1e-12) / factor


def round_to_10(value: float) -> int:
    """Round a numeric value to the nearest 10 (half away from zero)."""
    return int(round_half_up(value / 10.0, 0) * 10)


def board_info(board_num: int) -> Dict[str, Union[int, str]]:
    """Return dealer and vulnerability for a duplicate bridge board number (>= 1)."""
    if board_num < 1:
        raise ValueError(f"board_num must be >= 1, got {board_num}")
    idx = (board_num - 1) % 16
    dealer = DEALERS[idx % 4]
    vul = VULNERABILITIES[((idx % 4) + (idx // 4)) % 4]
    return {"board": board_num, "dealer": dealer, "vulnerability": vul}


def is_vulnerable(board_num: int, declarer: str) -> bool:
    """Return True if declarer ('N', 'S', 'E', 'W') is vulnerable on board_num."""
    d = declarer.strip().upper()
    if d not in DEALERS:
        raise ValueError(f"Invalid declarer '{declarer}'. Expected N, S, E, or W.")
    vul = board_info(board_num)["vulnerability"]
    if vul == "Both":
        return True
    if vul == "None":
        return False
    if vul == "NS":
        return d in ("N", "S")
    return d in ("E", "W")


def parse_contract(contract_str: str) -> Optional[Tuple[int, str, int]]:
    """
    Parse a contract string like '3NT', '4SX', '6DXX', 'PASS', 'PO'.
    Returns None for Passed Out, or (level, strain, doubled) where doubled in {0, 1, 2}.
    """
    s = contract_str.strip().upper().replace(" ", "")
    if s in ("PASS", "PASSED", "PASSEDOUT", "PO", "P", "AP", "ALLPASS"):
        return None
    match = re.fullmatch(r"([1-7])(C|D|H|S|NT|N)(XX|X|\*\*|\*)?", s)
    if not match:
        raise ValueError(f"Invalid contract string: '{contract_str}'")
    level = int(match.group(1))
    strain = "NT" if match.group(2) in ("N", "NT") else match.group(2)
    dbl_raw = match.group(3) or ""
    if dbl_raw in ("XX", "**"):
        doubled = 2
    elif dbl_raw in ("X", "*"):
        doubled = 1
    else:
        doubled = 0
    return level, strain, doubled


def raw_score(
    level: int,
    strain: str,
    doubled: int,
    vulnerable: bool,
    tricks_made: int,
) -> int:
    """
    Calculate duplicate bridge raw score from declarer's perspective.
    Pass level=0 for Passed Out (returns 0).
    """
    if level == 0:
        return 0
    if not (1 <= level <= 7):
        raise ValueError(f"level must be 1..7 (or 0 for Passed Out), got {level}")
    strain = strain.strip().upper()
    if strain == "N":
        strain = "NT"
    if strain not in ("C", "D", "H", "S", "NT"):
        raise ValueError(f"Invalid strain '{strain}'. Expected C, D, H, S, or NT.")
    if doubled not in (0, 1, 2):
        raise ValueError(f"doubled must be 0, 1, or 2, got {doubled}")
    if not (0 <= tricks_made <= 13):
        raise ValueError(f"tricks_made must be 0..13, got {tricks_made}")

    target = 6 + level
    if tricks_made >= target:
        overtricks = tricks_made - target

        # 1. Base trick score (contracted tricks only)
        if strain in ("C", "D"):
            base = 20 * level
        elif strain in ("H", "S"):
            base = 30 * level
        else:  # NT
            base = 40 + 30 * (level - 1)

        trick_points = base * (2 ** doubled)

        # 2. Partscore / Game bonus
        if trick_points >= 100:
            game_bonus = 500 if vulnerable else 300
        else:
            game_bonus = 50

        # 3. Slam bonus (contracted level only)
        if level == 6:
            slam_bonus = 750 if vulnerable else 500
        elif level == 7:
            slam_bonus = 1500 if vulnerable else 1000
        else:
            slam_bonus = 0

        # 4. Insult bonus (making doubled / redoubled)
        insult_bonus = 50 * doubled

        # 5. Overtricks
        if doubled == 0:
            per_over = 20 if strain in ("C", "D") else 30
        elif doubled == 1:
            per_over = 200 if vulnerable else 100
        else:  # doubled == 2
            per_over = 400 if vulnerable else 200
        overtrick_points = overtricks * per_over

        return trick_points + game_bonus + slam_bonus + insult_bonus + overtrick_points

    # Defeated contract (undertricks)
    down = target - tricks_made
    if doubled == 0:
        penalty = down * (100 if vulnerable else 50)
    else:
        mult = 1 if doubled == 1 else 2
        if vulnerable:
            # Doubled Vul: 1st = 200, 2nd+ = 300 each
            penalty = mult * (200 + 300 * (down - 1))
        else:
            # Doubled NV: 1st = 100, 2nd & 3rd = 200 each, 4th+ = 300 each
            if down == 1:
                penalty = mult * 100
            elif down in (2, 3):
                penalty = mult * (100 + 200 * (down - 1))
            else:
                penalty = mult * (100 + 400 + 300 * (down - 3))
    return -penalty


def ns_raw_score(
    board_num: int,
    declarer: str,
    contract_str: str,
    tricks_made: int,
) -> int:
    """Compute raw score normalized to the North-South (NS) perspective."""
    parsed = parse_contract(contract_str)
    if parsed is None:
        return 0
    level, strain, doubled = parsed
    d = declarer.strip().upper()
    vul = is_vulnerable(board_num, d)
    score = raw_score(level, strain, doubled, vul, tricks_made)
    return score if d in ("N", "S") else -score


def diff_to_imp(diff: int) -> int:
    """Convert signed raw point difference into signed WBF IMPs (-24..+24)."""
    if diff == 0:
        return 0
    sign = 1 if diff > 0 else -1
    adiff = abs(diff)
    for imps, upper in enumerate(WBF_IMP_UPPER_BOUNDS):
        if adiff <= upper:
            return sign * imps
    return sign * 24


def wbf_continuous_vp(imp_diff: int, boards: int) -> Tuple[float, float]:
    """
    Official WBF 20-0 Continuous Victory Point scale.
    imp_diff = Team A IMPs - Team B IMPs.
    Returns (vp_a, vp_b) rounded to 2 decimal places, summing to 20.00.
    """
    if boards < 1:
        raise ValueError(f"boards must be >= 1, got {boards}")
    if imp_diff == 0:
        return 10.00, 10.00

    margin = abs(imp_diff)
    v0 = 15.0 * math.sqrt(boards)
    if margin >= v0:
        vp_win = 20.00
    else:
        raw_vp = 10.0 + 10.0 * (1.0 - TAU ** (3.0 * margin / v0)) / (1.0 - TAU ** 3)
        vp_win = min(20.00, round_half_up(raw_vp, 2))
    vp_lose = round_half_up(20.00 - vp_win, 2)
    return (vp_win, vp_lose) if imp_diff > 0 else (vp_lose, vp_win)


def wbf_discrete_vp(imp_diff: int, boards: int) -> Tuple[int, int]:
    """Discrete integer 20-0 VP scale derived from the WBF continuous VP scale."""
    vp_a, _ = wbf_continuous_vp(imp_diff, boards)
    int_a = int(round_half_up(vp_a, 0))
    return int_a, 20 - int_a


def score_matchpoints(
    ns_scores: Sequence[int],
    expected_tables: Optional[int] = None,
) -> List[Dict[str, float]]:
    """
    Compute Matchpoints (2-1-0 scale) and percentages for NS scores on a board.
    If expected_tables > len(ns_scores), applies the Neuberg adjustment.
    """
    m = len(ns_scores)
    if m < 2:
        raise ValueError("Need at least 2 table results to score matchpoints.")
    n = expected_tables if expected_tables is not None else m
    if n < m:
        raise ValueError("expected_tables cannot be less than actual results.")

    max_mp = 2 * (n - 1)
    results: List[Dict[str, float]] = []
    for i, s in enumerate(ns_scores):
        raw_mp = 0.0
        for j, other in enumerate(ns_scores):
            if i == j:
                continue
            if s > other:
                raw_mp += 2.0
            elif s == other:
                raw_mp += 1.0
        adj_mp = (n / m) * (raw_mp + 1.0) - 1.0 if n > m else raw_mp
        pct_ns = (adj_mp / max_mp) * 100.0
        results.append(
            {
                "ns_score": s,
                "mp_ns": round_half_up(adj_mp, 2),
                "mp_ew": round_half_up(max_mp - adj_mp, 2),
                "pct_ns": round_half_up(pct_ns, 2),
                "pct_ew": round_half_up(100.0 - pct_ns, 2),
            }
        )
    return results


def score_butler(
    ns_scores: Sequence[int],
    drop_extremes: bool = True,
    min_for_trim: int = 5,
) -> Dict[str, object]:
    """Compute Butler datum (rounded to nearest 10) and Butler IMPs for each NS score."""
    if not ns_scores:
        raise ValueError("ns_scores cannot be empty.")
    sorted_scores = sorted(ns_scores)
    if drop_extremes and len(sorted_scores) >= min_for_trim:
        trimmed = sorted_scores[1:-1]
    else:
        trimmed = sorted_scores
    datum = round_to_10(sum(trimmed) / len(trimmed))
    entries = []
    for s in ns_scores:
        imp_ns = diff_to_imp(s - datum)
        entries.append({"ns_score": s, "imp_ns": imp_ns, "imp_ew": -imp_ns})
    return {"datum": datum, "trimmed_count": len(trimmed), "results": entries}


def score_cross_imp(ns_scores: Sequence[int]) -> List[Dict[str, float]]:
    """Compute Cross-IMP (total and average across all other tables) for each NS score."""
    n = len(ns_scores)
    if n < 2:
        raise ValueError("Need at least 2 table results for Cross-IMP.")
    results: List[Dict[str, float]] = []
    for i, s in enumerate(ns_scores):
        total = sum(diff_to_imp(s - other) for j, other in enumerate(ns_scores) if i != j)
        avg = total / (n - 1)
        results.append(
            {
                "ns_score": s,
                "total_imp_ns": total,
                "avg_imp_ns": round_half_up(avg, 2),
                "avg_imp_ew": round_half_up(-avg, 2),
            }
        )
    return results


def berger_round_robin(
    participants: Sequence[Union[int, str]],
    double_rr: bool = False,
) -> List[Dict[str, object]]:
    """
    Generate a Round Robin schedule using the Berger / Circle method.
    Handles odd participant counts by adding 'BYE'.
    """
    items: List[Union[int, str]] = list(participants)
    if len(items) < 2:
        raise ValueError("Need at least 2 participants.")
    if len(items) % 2 == 1:
        items.append("BYE")

    n = len(items)
    num_rounds = n - 1
    fixed = items[-1]
    rotating = items[:-1]

    rr1_rounds: List[Dict[str, object]] = []
    for r in range(num_rounds):
        order = rotating + [fixed]
        matches = []
        for i in range(n // 2):
            home = order[i]
            away = order[n - 1 - i]
            # Alternate home/away for the fixed participant on odd rounds
            if i == 0 and r % 2 == 1:
                home, away = away, home
            matches.append({"table": i + 1, "home": home, "away": away})
        rr1_rounds.append({"rr": 1, "round": r + 1, "matches": matches})
        rotating = [rotating[-1]] + rotating[:-1]

    if not double_rr:
        return rr1_rounds

    rr2_rounds: List[Dict[str, object]] = []
    for rd in rr1_rounds:
        swapped = [
            {"table": m["table"], "home": m["away"], "away": m["home"]}
            for m in rd["matches"]  # type: ignore[index]
        ]
        rr2_rounds.append({"rr": 2, "round": rd["round"], "matches": swapped})
    return rr1_rounds + rr2_rounds


def run_self_test() -> None:
    """Verify all bridge scoring rules, WBF tables, and schedules."""
    # 1. Board dealer & vulnerability 16-board cycle
    assert board_info(1) == {"board": 1, "dealer": "N", "vulnerability": "None"}
    assert board_info(2) == {"board": 2, "dealer": "E", "vulnerability": "NS"}
    assert board_info(3) == {"board": 3, "dealer": "S", "vulnerability": "EW"}
    assert board_info(4) == {"board": 4, "dealer": "W", "vulnerability": "Both"}
    assert board_info(16) == {"board": 16, "dealer": "W", "vulnerability": "EW"}
    assert board_info(17)["dealer"] == "N" and board_info(17)["vulnerability"] == "None"
    assert board_info(48)["dealer"] == "W" and board_info(48)["vulnerability"] == "EW"

    # 2. Raw contract scores
    assert raw_score(0, "NT", 0, False, 0) == 0  # Passed out
    assert raw_score(3, "NT", 0, False, 9) == 400
    assert raw_score(3, "NT", 0, True, 9) == 600
    assert raw_score(3, "NT", 0, True, 10) == 630
    assert raw_score(4, "S", 0, False, 10) == 420
    assert raw_score(4, "S", 0, True, 11) == 650
    assert raw_score(2, "C", 0, False, 8) == 90
    assert raw_score(2, "C", 1, False, 8) == 180  # 40*2=80 + 50 partscore + 50 insult
    assert raw_score(2, "H", 1, False, 8) == 470  # 60*2=120 (>=100 game!) + 300 + 50 insult
    assert raw_score(2, "H", 1, True, 9) == 870   # 120 + 500 + 50 + 200
    assert raw_score(1, "NT", 2, True, 8) == 1160 # 160 + 500 + 100 + 400
    assert raw_score(6, "S", 0, False, 12) == 980
    assert raw_score(6, "S", 0, True, 12) == 1430
    assert raw_score(7, "NT", 0, True, 13) == 2220
    assert raw_score(7, "NT", 2, True, 13) == 2980  # 220*4=880 + 500 + 1500 + 100

    # Undertricks
    assert raw_score(4, "S", 0, False, 8) == -100
    assert raw_score(4, "S", 0, True, 8) == -200
    assert raw_score(4, "S", 1, False, 9) == -100
    assert raw_score(4, "S", 1, False, 8) == -300
    assert raw_score(4, "S", 1, False, 7) == -500
    assert raw_score(4, "S", 1, False, 6) == -800
    assert raw_score(4, "S", 1, False, 5) == -1100
    assert raw_score(4, "S", 1, True, 9) == -200
    assert raw_score(4, "S", 1, True, 8) == -500
    assert raw_score(4, "S", 1, True, 7) == -800
    assert raw_score(4, "S", 2, False, 6) == -1600
    assert raw_score(4, "S", 2, True, 8) == -1000

    # NS perspective helper
    assert ns_raw_score(2, "S", "4S", 10) == 620   # Board 2: NS Vul
    assert ns_raw_score(2, "E", "4S", 10) == -420  # Board 2: EW NV

    # 3. WBF IMP conversion
    assert diff_to_imp(0) == 0
    assert diff_to_imp(10) == 0
    assert diff_to_imp(20) == 1
    assert diff_to_imp(40) == 1
    assert diff_to_imp(50) == 2
    assert diff_to_imp(420) == 9
    assert diff_to_imp(-430) == -10
    assert diff_to_imp(3990) == 23
    assert diff_to_imp(4000) == 24
    assert diff_to_imp(-5000) == -24

    # 4. WBF 20-0 Continuous VP scale
    assert wbf_continuous_vp(0, 16) == (10.00, 10.00)
    assert wbf_continuous_vp(20, 16) == (15.00, 5.00)
    assert wbf_continuous_vp(60, 16) == (20.00, 0.00)
    assert wbf_continuous_vp(-20, 16) == (5.00, 15.00)
    assert wbf_continuous_vp(1, 6) == (10.50, 9.50)
    assert wbf_continuous_vp(10, 6) == (14.25, 5.75)
    assert wbf_continuous_vp(37, 6) == (20.00, 0.00)
    assert wbf_continuous_vp(1, 8) == (10.44, 9.56)
    assert wbf_continuous_vp(10, 8) == (13.78, 6.22)
    assert wbf_continuous_vp(43, 8) == (20.00, 0.00)

    # 5. Matchpoints, Butler, Cross-IMP
    mp = score_matchpoints([420, 420, 450, -50])
    assert mp[2]["pct_ns"] == 100.0 and mp[3]["pct_ns"] == 0.0
    assert mp[0]["pct_ns"] == 50.0 and mp[1]["pct_ns"] == 50.0

    butler = score_butler([-50, 420, 420, 450, 620])
    # Sorted: [-50, 420, 420, 450, 620] -> trimmed: [420, 420, 450] -> mean 430 -> datum 430
    assert butler["datum"] == 430

    ximp = score_cross_imp([420, 420, -50])
    # 420 vs 420 = 0, 420 vs -50 = diff 470 = +10 IMP -> total +10, avg +5.0
    assert ximp[0]["total_imp_ns"] == 10 and ximp[0]["avg_imp_ns"] == 5.0
    assert ximp[2]["total_imp_ns"] == -20 and ximp[2]["avg_imp_ns"] == -10.0

    # 6. Round Robin schedules (PON 14-team 2RR & 10-team 2RR)
    rr14 = berger_round_robin(list(range(1, 15)), double_rr=True)
    assert len(rr14) == 26 and len(rr14[0]["matches"]) == 7  # type: ignore[arg-type]
    rr10 = berger_round_robin(list(range(1, 11)), double_rr=True)
    assert len(rr10) == 18 and len(rr10[0]["matches"]) == 5  # type: ignore[arg-type]

    print("ALL BRIDGE SCORING SELF-TESTS PASSED.")


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Duplicate Bridge Scoring CLI (WBF/GABSI)")
    sub = parser.add_subparsers(dest="cmd")

    sub.add_parser("self-test", help="Run built-in scoring verification tests")

    p_board = sub.add_parser("board", help="Get board dealer & vulnerability")
    p_board.add_argument("board_num", type=int)

    p_raw = sub.add_parser("raw", help="Compute NS raw score for a contract")
    p_raw.add_argument("board_num", type=int)
    p_raw.add_argument("declarer", type=str, help="N, S, E, or W")
    p_raw.add_argument("contract", type=str, help="e.g. 3NT, 4SX, 6C, PASS")
    p_raw.add_argument("tricks", type=int, help="Tricks made by declarer (0..13)")

    p_imp = sub.add_parser("imp", help="Convert signed raw point diff to WBF IMP")
    p_imp.add_argument("diff", type=int)

    p_vp = sub.add_parser("vp", help="Convert IMP diff to WBF 20-0 Continuous VP")
    p_vp.add_argument("imp_diff", type=int)
    p_vp.add_argument("boards", type=int)

    p_mp = sub.add_parser("mp", help="Score Matchpoints for comma-separated NS scores")
    p_mp.add_argument("scores", type=str, help="Comma-separated NS scores, e.g. 420,420,450,-50")
    p_mp.add_argument("--expected-tables", type=int, default=None)

    p_butler = sub.add_parser("butler", help="Score Butler IMP for comma-separated NS scores")
    p_butler.add_argument("scores", type=str)
    p_butler.add_argument("--no-trim", action="store_true")

    p_ximp = sub.add_parser("cross-imp", help="Score Cross-IMP for comma-separated NS scores")
    p_ximp.add_argument("scores", type=str)

    p_rr = sub.add_parser("rr", help="Generate Berger Round Robin schedule")
    p_rr.add_argument("count", type=int, help="Number of teams/pairs")
    p_rr.add_argument("--double", action="store_true", help="Generate Double Round Robin (2 RR)")

    args = parser.parse_args(argv)
    if args.cmd == "self-test":
        run_self_test()
    elif args.cmd == "board":
        print(json.dumps(board_info(args.board_num), indent=2))
    elif args.cmd == "raw":
        info = board_info(args.board_num)
        ns = ns_raw_score(args.board_num, args.declarer, args.contract, args.tricks)
        print(json.dumps({**info, "declarer": args.declarer.upper(), "contract": args.contract.upper(), "tricks": args.tricks, "ns_score": ns}, indent=2))
    elif args.cmd == "imp":
        print(json.dumps({"diff": args.diff, "imp": diff_to_imp(args.diff)}, indent=2))
    elif args.cmd == "vp":
        vp_a, vp_b = wbf_continuous_vp(args.imp_diff, args.boards)
        d_a, d_b = wbf_discrete_vp(args.imp_diff, args.boards)
        print(json.dumps({"imp_diff": args.imp_diff, "boards": args.boards, "continuous_vp": [vp_a, vp_b], "discrete_vp": [d_a, d_b]}, indent=2))
    elif args.cmd == "mp":
        scores = [int(x.strip()) for x in args.scores.split(",") if x.strip()]
        print(json.dumps(score_matchpoints(scores, args.expected_tables), indent=2))
    elif args.cmd == "butler":
        scores = [int(x.strip()) for x in args.scores.split(",") if x.strip()]
        print(json.dumps(score_butler(scores, drop_extremes=not args.no_trim), indent=2))
    elif args.cmd == "cross-imp":
        scores = [int(x.strip()) for x in args.scores.split(",") if x.strip()]
        print(json.dumps(score_cross_imp(scores), indent=2))
    elif args.cmd == "rr":
        schedule = berger_round_robin(list(range(1, args.count + 1)), double_rr=args.double)
        print(json.dumps(schedule, indent=2))
    else:
        parser.print_help()
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
