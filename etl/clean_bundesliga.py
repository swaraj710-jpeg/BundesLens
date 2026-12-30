"""Build season snapshots; pass --season 2026 to refresh the live season."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'analysis'))
from etl import main
if __name__=='__main__': main()
