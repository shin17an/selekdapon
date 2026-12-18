#!/usr/bin/env python3
"""
Extract all Bridge Hand Records, Double Dummy Makeables, and Optimum Results
from BOS PDF files (Selekda Putra RR1 Hari 1.pdf & Selekda Putri RR1 Hari 1.pdf)
and validate every single deal with a strict 52-card checksum.
"""

import json
import re
import sys
from pathlib import Path
import pymupdf

SUITS = ("S", "H", "D", "C")
ALL_RANKS = set("AKQJT98765432")
HCP_MAP = {"A": 4, "K": 3, "Q": 2, "J": 1}
DEALERS = ("N", "E", "S", "W")
VULS = ("None", "NS", "EW", "Both")


def calc_hcp(hand: dict) -> int:
    return sum(HCP_MAP.get(ch, 0) for s in SUITS for ch in hand[s])


def validate_deal(board_no: int, hands: dict) -> None:
    seen = set()
    for seat in ("N", "E", "S", "W"):
        total_cards = 0
        for s in SUITS:
            holding = hands[seat][s]
            if holding == "-":
                continue
            for ch in holding:
                if ch not in ALL_RANKS:
                    raise ValueError(f"Board {board_no} {seat} {s}: invalid card '{ch}' in '{holding}'")
                card = f"{s}{ch}"
                if card in seen:
                    raise ValueError(f"Board {board_no}: duplicate card {card}")
                seen.add(card)
                total_cards += 1
        if total_cards != 13:
            raise ValueError(f"Board {board_no} {seat}: expected 13 cards, got {total_cards} ({hands[seat]})")
    if len(seen) != 52:
        raise ValueError(f"Board {board_no}: expected 52 unique cards, got {len(seen)}")


def parse_bos_pdf(pdf_path: Path) -> list:
    doc = pymupdf.open(str(pdf_path))
    deals = []

    for page_idx, page in enumerate(doc):
        # Each page has a 3-column x 4-row grid of board cells inside the main box
        # Inspect exact bounding rectangle of all drawings or use normalized page coords
        w = page.rect.width
        h = page.rect.height
        words = page.get_text("words")  # (x0, y0, x1, y1, text, block_no, line_no, word_no)

        # Find all "Opt res:" anchors to locate each board box reliably!
        # Even better: find the large board number text inside each cell using get_text("dict")
        text_dict = page.get_text("dict")
        board_anchors = []
        for block in text_dict["blocks"]:
            if block["type"] != 0:
                continue
            for line in block["lines"]:
                for span in line["spans"]:
                    txt = span["text"].strip()
                    # BOS prints the board number in bold large font (> 18pt)
                    if span["size"] >= 18 and re.fullmatch(r"\d{1,2}", txt):
                        bx0, by0, bx1, by1 = span["bbox"]
                        board_anchors.append((int(txt), (bx0 + bx1) / 2, (by0 + by1) / 2))

        board_anchors.sort(key=lambda t: t[0])
        if not board_anchors:
            continue

        # Each board cell in BOS 3x4 layout: compute cell bounds around each anchor
        # Measure column/row pitch from anchors or standard page grid
        # On A4 portrait (595 x 842), 3 cols across ~28..567 (width ~180), 4 rows across ~70..770 (height ~175)
        col_xs = sorted({round(a[1] / 40) * 40 for a in board_anchors})
        row_ys = sorted({round(a[2] / 40) * 40 for a in board_anchors})

        # Estimate cell width & height
        cell_w = (w - 56) / 3.0
        cell_h = 175.0
        if len(col_xs) >= 2:
            diffs = [col_xs[i+1] - col_xs[i] for i in range(len(col_xs)-1)]
            cell_w = min(diffs)
        if len(row_ys) >= 2:
            diffs = [row_ys[i+1] - row_ys[i] for i in range(len(row_ys)-1)]
            cell_h = min(diffs)

        for bnum, ax, ay in board_anchors:
            # Determine cell rectangle relative to board number center (ax, ay)
            # In BOS layout, board number sits near center of the box (slightly above vertical center, horizontally centered)
            # Let's check exact bounds: cell spans roughly [ax - 0.5*cell_w, ax + 0.5*cell_w] and [ay - 0.48*cell_h, ay + 0.54*cell_h]
            # Better yet: assign every span on the page to its nearest board anchor!
            pass

        # Extract exact 3x4 grid rectangles from drawn vertical & horizontal grid lines
        drawings = page.get_drawings()
        v_xs = sorted({round(d["rect"].x0, 1) for d in drawings if d["rect"].width < 2 and d["rect"].height > 100})
        h_ys = sorted({round(d["rect"].y0, 1) for d in drawings if d["rect"].height < 2 and d["rect"].width > 100})
        # Deduplicate lines closer than 5pt
        def dedup(vals):
            out = []
            for v in vals:
                if not out or v - out[-1] > 5:
                    out.append(v)
            return out
        v_xs = dedup(v_xs)
        h_ys = dedup(h_ys)
        rects = []
        for r_i in range(len(h_ys) - 1):
            for c_i in range(len(v_xs) - 1):
                rects.append(pymupdf.Rect(v_xs[c_i], h_ys[r_i], v_xs[c_i + 1], h_ys[r_i + 1]))

        # Match each board_anchor to the rect containing (ax, ay)
        cell_map = {}
        for bnum, ax, ay in board_anchors:
            matched_rect = None
            for r in rects:
                if r.x0 <= ax <= r.x1 and r.y0 <= ay <= r.y1:
                    matched_rect = r
                    break
            if matched_rect is None:
                # Fallback bounding box around anchor
                matched_rect = pymupdf.Rect(ax - 90, ay - 75, ax + 90, ay + 100)
            cell_map[bnum] = (matched_rect, ax, ay)

        # Collect all text spans per board cell
        for bnum in sorted(cell_map.keys()):
            rect, ax, ay = cell_map[bnum]
            cell_spans = []
            for block in text_dict["blocks"]:
                if block["type"] != 0:
                    continue
                for line in block["lines"]:
                    for span in line["spans"]:
                        sx0, sy0, sx1, sy1 = span["bbox"]
                        cx, cy = (sx0 + sx1) / 2, (sy0 + sy1) / 2
                        if rect.x0 + 0.5 <= cx <= rect.x1 - 0.5 and rect.y0 + 0.5 <= cy <= rect.y1 - 0.5:
                            txt = span["text"].strip()
                            if txt:
                                cell_spans.append({
                                    "text": txt,
                                    "x0": sx0, "y0": sy0, "x1": sx1, "y1": sy1,
                                    "cx": cx, "cy": cy, "size": span["size"]
                                })

            # Extract Opt res string
            opt_parts = [s["text"] for s in sorted(cell_spans, key=lambda z: (round(z["y0"], 1), z["x0"])) if "Opt res:" in s["text"] or (s["y0"] > rect.y1 - 18 and s["x0"] > rect.x0 + 50)]
            opt_line = " ".join(opt_parts)
            opt_match = re.search(r"Opt res:\s*(.+)", opt_line)
            opt_result = opt_match.group(1).strip() if opt_match else ""
            # Clean unicode minus
            opt_result = opt_result.replace("\u2212", "-")

            # Find all suit symbols (♠ ♥ ♦ ♣) — there are exactly 16 per board (4 seats x 4 suits)!
            suit_sym_map = {"♠": "S", "♥": "H", "♦": "D", "♣": "C"}
            suit_items = []
            for s in cell_spans:
                if s["text"] in suit_sym_map:
                    suit_items.append((suit_sym_map[s["text"]], s))
                elif len(s["text"]) >= 2 and s["text"][0] in suit_sym_map:
                    suit_items.append((suit_sym_map[s["text"][0]], s))

            # Group suit items into 4 hands by position relative to (ax, ay)
            # In BOS layout:
            # North: top (cy < ay - 15)
            # South: bottom (cy > ay + 25)
            # West: middle-left (cx < ax)
            # East: middle-right (cx > ax)
            # Wait: let's cluster by x0 of the suit symbols!
            # North & South share roughly the same x (around ax - 15..ax + 10), West is left (near rect.x0 + 2), East is right (near ax + 25)
            hands = {seat: {su: "-" for su in SUITS} for seat in ("N", "E", "S", "W")}

            # Better: find the 4 "♠" symbols! They define the exact top-left of N, W, E, S hands!
            spades = [s for su, s in suit_items if su == "S"]
            if len(spades) != 4:
                raise RuntimeError(f"Board {bnum}: expected 4 spade symbols, found {len(spades)}")

            # Identify seats from the 4 spade anchors:
            # Topmost y -> North
            # Bottommost y -> South
            # Remaining two: smaller x -> West, larger x -> East
            spades_by_y = sorted(spades, key=lambda s: s["cy"])
            n_sp = spades_by_y[0]
            s_sp = spades_by_y[3]
            mid_two = sorted(spades_by_y[1:3], key=lambda s: s["cx"])
            w_sp = mid_two[0]
            e_sp = mid_two[1]
            seat_anchors = {"N": n_sp, "W": w_sp, "E": e_sp, "S": s_sp}

            # For each seat, find its 4 suit symbols (closest x within +-8pt, and y within [sp.cy - 2, sp.cy + 46])
            for seat, sp in seat_anchors.items():
                for su, sym in suit_items:
                    if abs(sym["cx"] - sp["cx"]) <= 8 and (sp["cy"] - 3) <= sym["cy"] <= (sp["cy"] + 48):
                        # If holding text is inside the same span
                        if len(sym["text"]) > 1:
                            holding = sym["text"][1:].strip()
                        else:
                            # Find the text span immediately to the right of sym on the same line
                            cands = [
                                c for c in cell_spans
                                if c is not sym
                                and abs(c["cy"] - sym["cy"]) <= 4.5
                                and c["x0"] >= sym["x1"] - 3
                                and c["x0"] <= sym["x1"] + 20
                                and re.fullmatch(r"[AKQJT98765432\-]+", c["text"])
                            ]
                            cands.sort(key=lambda c: c["x0"])
                            holding = cands[0]["text"] if cands else "-"
                        hands[seat][su] = holding if holding else "-"

            validate_deal(bnum, hands)

            # Extract Double Dummy Makeables from the left mini-table (x < rect.x0 + 48)
            # BOS prints small rows: N S / N x y / S x y / H x y / D x y / C x y (and E W block below)
            dd = {"N": {}, "S": {}, "E": {}, "W": {}}
            left_spans = [
                s for s in cell_spans
                if s["x0"] < rect.x0 + 50 and s["size"] < 9.5
            ]
            # Group left_spans by line y (within 2.5pt)
            left_spans.sort(key=lambda s: (s["cy"], s["x0"]))
            lines_grouped = []
            for s in left_spans:
                if not lines_grouped or abs(s["cy"] - lines_grouped[-1][0]["cy"]) > 3.0:
                    lines_grouped.append([s])
                else:
                    lines_grouped[-1].append(s)

            current_side = None  # "NS" or "EW"
            col_positions = None
            for grp in lines_grouped:
                grp.sort(key=lambda s: s["x0"])
                texts = [g["text"] for g in grp]
                joined = " ".join(texts)
                if joined == "N S" or texts == ["N", "S"]:
                    current_side = "NS"
                    col_positions = (grp[0]["cx"], grp[1]["cx"])
                    continue
                if joined == "E W" or texts == ["E", "W"]:
                    current_side = "EW"
                    col_positions = (grp[0]["cx"], grp[1]["cx"])
                    continue
                if current_side and texts and texts[0] in ("N", "S", "H", "D", "C"):
                    strain = "NT" if texts[0] == "N" else texts[0]
                    # Check digits in remaining tokens
                    nums = [g for g in grp[1:] if re.fullmatch(r"[1-7]", g["text"])]
                    if len(nums) == 2:
                        if current_side == "NS":
                            dd["N"][strain] = int(nums[0]["text"])
                            dd["S"][strain] = int(nums[1]["text"])
                        else:
                            dd["E"][strain] = int(nums[0]["text"])
                            dd["W"][strain] = int(nums[1]["text"])
                    elif len(nums) == 1 and col_positions:
                        val = int(nums[0]["text"])
                        d0 = abs(nums[0]["cx"] - col_positions[0])
                        d1 = abs(nums[0]["cx"] - col_positions[1])
                        if current_side == "NS":
                            dd["N" if d0 <= d1 else "S"][strain] = val
                        else:
                            dd["E" if d0 <= d1 else "W"][strain] = val

            idx = (bnum - 1) % 16
            dealer = DEALERS[idx % 4]
            vul = VULS[((idx % 4) + (idx // 4)) % 4]

            deals.append({
                "board_no": bnum,
                "dealer": dealer,
                "vulnerability": vul,
                "hands": hands,
                "hcp": {seat: calc_hcp(hands[seat]) for seat in ("N", "E", "S", "W")},
                "dd_makeables": dd,
                "opt_result": opt_result,
            })

    deals.sort(key=lambda d: d["board_no"])
    return deals


def main():
    root = Path(r"D:\Project\Scorer Seleksi PON")
    putra_pdf = root / "Aset" / "Putra" / "Selekda Putra RR1  Hari 1.pdf"
    putri_pdf = root / "Aset" / "Putri" / "Selekda Putri RR1  Hari 1.pdf"

    putra_deals = parse_bos_pdf(putra_pdf)
    putri_deals = parse_bos_pdf(putri_pdf)

    out_dir = root / "scripts"
    out_dir.mkdir(exist_ok=True)
    out_path = out_dir / "extracted-hands-day1.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"putra": putra_deals, "putri": putri_deals}, f, indent=2, ensure_ascii=False)

    print(f"SUCCESS: Extracted & 52-card verified {len(putra_deals)} Putra deals and {len(putri_deals)} Putri deals -> {out_path}")
    print("Sample Putra Board 1:", json.dumps(putra_deals[0], ensure_ascii=False))
    print("Sample Putri Board 1:", json.dumps(putri_deals[0], ensure_ascii=False))


if __name__ == "__main__":
    main()
