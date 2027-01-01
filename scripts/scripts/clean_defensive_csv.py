import argparse
import numpy as np
import pandas as pd

ALIASES = {
    "Player": ["Player"],
    "Squad": ["Squad", "Team"],
    "Comp": ["Comp", "League"],
    "Pos": ["Pos", "Position"],
    "Age": ["Age"],
    "MP": ["MP"],
    "Starts": ["Starts"],
    "Min": ["Min"],
    "90s": ["90s"],
    "Tkl": ["Tkl"],
    "TklW": ["TklW", "TklWon"],
    "Chal_Att": ["Att_stats_defense", "TklDriAtt"],
    "Chal_Tkl_Pct": ["Tkl%", "TklDri%"],
    "Dribbled_Past": ["Lost", "TklDriPast"],
    "Blocks": ["Blocks_stats_defense", "Blocks"],
    "Sh_Blocked": ["Sh_stats_defense", "BlkSh"],
    "Pass_Blocked": ["Pass", "BlkPass"],
    "Int": ["Int"],
    "Clr": ["Clr"],
    "Err": ["Err"],
    "Recov": ["Recov"],
    "Fls": ["Fls", "Fouls"],
    "CrdY": ["CrdY"],
    "CrdR": ["CrdR"],
    "OG": ["OG"],
    "PKcon": ["PKcon"],
    "Aerial_Won": ["Won", "AerWon"],
    "Aerial_Lost": ["Lost_stats_misc", "AerLost"],
    "Aerial_Won_Pct": ["Won%", "AerWon%"],
}


def detect_read_csv(path: str) -> pd.DataFrame:
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        for sep in (",", ";"):
            try:
                df = pd.read_csv(path, sep=sep, encoding=enc)
                if df.shape[1] >= 10:
                    return df
            except Exception:
                continue
    raise ValueError(f"Could not parse CSV: {path}")


def clean_season(input_path: str, output_path: str, values_are_per90: bool = False) -> None:
    df = detect_read_csv(input_path)
    comp_col = next((c for c in ALIASES["Comp"] if c in df.columns), None)
    if not comp_col:
        raise ValueError(f"No Comp/League column in {input_path}. First cols: {list(df.columns)[:15]}")

    bl = df[df[comp_col].astype(str).str.contains("Bundesliga", case=False, na=False)].copy()
    if bl.empty:
        raise ValueError(f"No Bundesliga rows found under '{comp_col}'. Unique: {df[comp_col].dropna().unique()[:10]}")

    out = pd.DataFrame(index=bl.index)
    mapped = []
    for target, candidates in ALIASES.items():
        if target == "Comp":
            continue
        match = next((c for c in candidates if c in bl.columns), None)
        if match is not None:
            out[target] = bl[match]
            mapped.append(f"{target}<-{match}")

    # Strip trailing FBref backslash player IDs if present (e.g. "Joshua Kimmich\\...")
    if "Player" in out.columns:
        out["Player"] = out["Player"].astype(str).str.split("\\").str[0].str.strip()

    for col in out.columns:
        if col not in {"Player", "Squad", "Pos"}:
            out[col] = pd.to_numeric(out[col], errors="coerce")

    nineties = out["Min"] / 90.0
    valid_min = nineties > 0

    for col in ["Tkl", "TklW", "Int", "Clr", "Blocks", "Dribbled_Past", "Err", "Recov", "Fls"]:
        if col in out.columns:
            if values_are_per90:
                out[f"{col}_per90"] = out[col].round(3)
                out[col] = np.where(valid_min, (out[col] * nineties).round(1), np.nan)
            else:
                out[f"{col}_per90"] = np.where(valid_min, (out[col] / nineties).round(3), np.nan)

    full_parts = ["Tkl", "Int", "Clr", "Blocks"]
    if all(c in out.columns for c in full_parts):
        out["DefActions"] = out[full_parts].sum(axis=1)
        out["DefActions_per90"] = out[[f"{c}_per90" for c in full_parts]].sum(axis=1).round(3)
        mode = "Tkl+Int+Clr+Blocks"
    elif all(c in out.columns for c in ["TklW", "Int"]):
        out["DefActions"] = out[["TklW", "Int"]].sum(axis=1)
        out["DefActions_per90"] = out[["TklW_per90", "Int_per90"]].sum(axis=1).round(3)
        mode = "TklW+Int"
    else:
        mode = "partial/none"

    dups = int(out[out.duplicated(subset=["Player"], keep=False)]["Player"].nunique())
    out = out.sort_values(["Squad", "Min"], ascending=[True, False])
    out.to_csv(output_path, index=False)

    print(f"Saved {output_path}: {len(out)} rows | {out['Squad'].nunique()} clubs | {dups} transfer dups | DefActions={mode}")
    print("Mapped columns:", ", ".join(mapped))
    missing = [c for c in ["Tkl", "TklW", "Int", "Clr", "Blocks", "Dribbled_Past", "Err", "Recov", "Fls"] if c not in out.columns]
    if missing:
        print("Missing DF cols:", ", ".join(missing))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--input", required=True)
    p.add_argument("--output", required=True)
    p.add_argument("--per90", action="store_true", help="Set if source stats are already per 90 (e.g. vivovinco)")
    args = p.parse_args()
    clean_season(args.input, args.output, args.per90)