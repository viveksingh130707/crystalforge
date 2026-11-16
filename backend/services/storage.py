import sqlite3, json
from datetime import datetime, timezone
from backend.config import DB_PATH


def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DB_PATH)
    c.execute(
        "CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, created TEXT, kind TEXT, inputs TEXT, result TEXT)"
    )
    c.execute(
        "CREATE TABLE IF NOT EXISTS saved (material_id TEXT PRIMARY KEY, created TEXT, note TEXT)"
    )
    c.row_factory = sqlite3.Row
    return c


def log(kind, inputs, result):
    with connect() as c:
        x = c.execute(
            "INSERT INTO history(created,kind,inputs,result) VALUES (?,?,?,?)",
            (
                datetime.now(timezone.utc).isoformat(),
                kind,
                json.dumps(inputs),
                json.dumps(result),
            ),
        )
        return x.lastrowid


def history():
    with connect() as c:
        return [
            {
                **dict(r),
                "inputs": json.loads(r["inputs"]),
                "result": json.loads(r["result"]),
            }
            for r in c.execute("SELECT * FROM history ORDER BY id DESC LIMIT 200")
        ]
