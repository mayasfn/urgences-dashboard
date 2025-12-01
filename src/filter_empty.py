# filter_passages_regions.py
# Usage:
#   python filter_passages_regions.py passages_urgences.csv -o passages_urgences.cleaned.csv
#   # or overwrite in place:
#   python filter_passages_regions.py passages_urgences.csv --inplace

import argparse
from pathlib import Path
import sys
import pandas as pd

BLOCKLIST = {
    "Miquelon-Langlade et Saint Pierre",
    "Saint-Barthélemy",
    "Saint-Martin",
}

def main():
    ap = argparse.ArgumentParser(description="Remove specified regions from passages_urgences CSV.")
    ap.add_argument("input_csv", help="Path to passages_urgences.csv")
    ap.add_argument("-o", "--output", help="Output CSV (default: <input>.cleaned.csv unless --inplace)")
    ap.add_argument("--inplace", action="store_true", help="Overwrite input in place")
    ap.add_argument("--col", default="region_name", help="Region column name (default: region_name)")
    ap.add_argument("--chunksize", type=int, default=250_000, help="Chunk size for large files")
    args = ap.parse_args()

    in_path = Path(args.input_csv)
    if not in_path.exists():
        print(f"ERROR: file not found: {in_path}", file=sys.stderr)
        sys.exit(1)

    out_path = in_path if args.inplace else Path(args.output or in_path.with_suffix(".cleaned.csv"))

    total_in = total_out = total_dropped = 0
    first = True

    # Force comma delimiter, exact match (trim only leading/trailing spaces)
    for enc in ("utf-8", "latin-1"):
        try:
            for chunk in pd.read_csv(in_path, sep=",", dtype=str, chunksize=args.chunksize, encoding=enc):
                total_in += len(chunk)
                if args.col not in chunk.columns:
                    print(f"ERROR: column '{args.col}' not found. Columns: {list(chunk.columns)[:10]}...", file=sys.stderr)
                    sys.exit(2)

                col = chunk[args.col].fillna("").str.strip()
                mask_drop = col.isin(BLOCKLIST)  # exact string match only
                kept = chunk.loc[~mask_drop]
                total_dropped += int(mask_drop.sum())
                total_out += len(kept)

                kept.to_csv(out_path, sep=",", index=False, mode=("w" if first else "a"),
                            header=first, encoding="utf-8")
                first = False
            break  # success with this encoding
        except UnicodeDecodeError:
            continue
    else:
        print("ERROR: could not decode file with utf-8 or latin-1.", file=sys.stderr)
        sys.exit(3)

    print(f"Done. Input rows: {total_in} | Removed: {total_dropped} | Kept: {total_out}")
    print(f"Written to: {out_path}")

if __name__ == "__main__":
    main()

# 1048017
# 1018586