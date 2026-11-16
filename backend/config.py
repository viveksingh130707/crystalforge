from pathlib import Path
import os
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
DB_PATH = Path(os.environ.get("CRYSTALFORGE_DB", str(ROOT / "data/application.db")))
