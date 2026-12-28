#!/usr/bin/env python3
"""Serve Iguana Frontline, store customer orders, and protect the crew job board."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from datetime import datetime, timezone
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
DB_PATH = DATA / "frontline.db"
LOGIN_PATH = DATA / "employee-login.txt"
HOST = "127.0.0.1"
PORT = int(os.environ.get("PORT", "5179"))
SESSION_HOURS = 12
COOKIE = "if_session"
MAIN_HOST = "iguanafrontline.com"
REDIRECT_HOSTS = {
    "iguanaabatement.com",
    "www.iguanaabatement.com",
    "www.iguanafrontline.com",
}

COUNTIES = {
    "Miami-Dade",
    "Broward",
    "Palm Beach",
    "Martin",
    "Monroe",
    "Collier",
    "Lee",
}
SERVICES = {
    "Site survey",
    "Removal",
    "Exclusion",
    "Full abatement",
    "Not sure yet",
}
PROPERTIES = {
    "Home",
    "HOA",
    "Commercial",
    "Dock or waterfront",
}
STATUSES = {"open", "in_progress", "done"}

login_failures: dict[str, list[float]] = {}


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str, salt: bytes) -> str:
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200_000)
    return digest.hex()


def ensure_store() -> None:
    DATA.mkdir(exist_ok=True)
    with connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS employees (
                username TEXT PRIMARY KEY,
                salt TEXT NOT NULL,
                password_hash TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                username TEXT NOT NULL,
                expires_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS jobs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                status TEXT NOT NULL,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                address TEXT NOT NULL,
                city TEXT NOT NULL,
                county TEXT NOT NULL,
                property TEXT NOT NULL,
                service TEXT NOT NULL,
                timing TEXT NOT NULL,
                details TEXT NOT NULL
            );
            """
        )
        row = conn.execute("SELECT username FROM employees LIMIT 1").fetchone()
        if row is None:
            password = os.environ.get("EMPLOYEE_PASSWORD") or secrets.token_urlsafe(9)
            salt = secrets.token_bytes(16)
            conn.execute(
                "INSERT INTO employees (username, salt, password_hash) VALUES (?, ?, ?)",
                ("employee", salt.hex(), hash_password(password, salt)),
            )
            LOGIN_PATH.write_text(
                "Iguana Frontline crew sign-in\n"
                "username: employee\n"
                f"password: {password}\n",
                encoding="utf-8",
            )


def clean(value: object, limit: int) -> str:
    text = " ".join(str(value or "").split())
    return text[:limit]


def read_json(handler: SimpleHTTPRequestHandler) -> dict:
    length = int(handler.headers.get("Content-Length") or "0")
    if length <= 0 or length > 20_000:
        raise ValueError("Request is too large or empty.")
    raw = handler.rfile.read(length)
    data = json.loads(raw.decode("utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object.")
    return data


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format: str, *args) -> None:
        print("[%s] %s" % (self.log_date_time_string(), format % args))

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def request_host(self) -> str:
        return (self.headers.get("Host") or "").split(":")[0].strip().lower()

    def redirect_to_main(self) -> bool:
        if self.request_host() not in REDIRECT_HOSTS:
            return False
        target = "https://" + MAIN_HOST + self.path
        self.send_response(301)
        self.send_header("Location", target)
        self.send_header("Content-Length", "0")
        self.end_headers()
        return True

    def do_GET(self) -> None:
        if self.redirect_to_main():
            return
        path = urlparse(self.path).path
        if path == "/api/session":
            user = self.current_user()
            self.send_json(200, {"signedIn": bool(user), "username": user or ""})
            return
        if path == "/api/jobs":
            if not self.current_user():
                self.send_json(401, {"error": "Sign in to see jobs."})
                return
            with connect() as conn:
                rows = conn.execute(
                    "SELECT * FROM jobs ORDER BY CASE status WHEN 'done' THEN 1 ELSE 0 END, id DESC"
                ).fetchall()
            self.send_json(200, {"jobs": [dict(row) for row in rows]})
            return
        if path.startswith("/api/"):
            self.send_json(404, {"error": "Not found."})
            return
        if path.startswith("/data"):
            self.send_error(404)
            return
        super().do_GET()

    def do_POST(self) -> None:
        if self.redirect_to_main():
            return
        path = urlparse(self.path).path
        try:
            if path == "/api/orders":
                self.create_order()
                return
            if path == "/api/login":
                self.login()
                return
            if path == "/api/logout":
                self.logout()
                return
            if path.startswith("/api/jobs/") and path.endswith("/status"):
                self.update_status(path)
                return
        except (ValueError, json.JSONDecodeError):
            self.send_json(400, {"error": "Check the form and try again."})
            return
        self.send_json(404, {"error": "Not found."})

    def create_order(self) -> None:
        data = read_json(self)
        if clean(data.get("company"), 80):
            self.send_json(200, {"ok": True, "order": "IF-0"})
            return
        order = {
            "name": clean(data.get("name"), 80),
            "email": clean(data.get("email"), 120),
            "phone": clean(data.get("phone"), 40),
            "address": clean(data.get("address"), 160),
            "city": clean(data.get("city"), 80),
            "county": clean(data.get("county"), 40),
            "property": clean(data.get("property"), 40),
            "service": clean(data.get("service"), 40),
            "timing": clean(data.get("timing"), 80),
            "details": clean(data.get("details"), 2000),
        }
        if len(order["name"]) < 2 or "@" not in order["email"] or len(order["phone"]) < 7:
            raise ValueError("Missing contact details.")
        if len(order["address"]) < 3 or len(order["city"]) < 2:
            raise ValueError("Missing property address.")
        if order["county"] not in COUNTIES or order["service"] not in SERVICES or order["property"] not in PROPERTIES:
            raise ValueError("Choose a county, property, and service.")
        with connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO jobs (
                    created_at, status, name, email, phone, address, city, county,
                    property, service, timing, details
                ) VALUES (?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    now_iso(),
                    order["name"],
                    order["email"],
                    order["phone"],
                    order["address"],
                    order["city"],
                    order["county"],
                    order["property"],
                    order["service"],
                    order["timing"],
                    order["details"],
                ),
            )
            job_id = cur.lastrowid
        self.send_json(201, {"ok": True, "order": f"IF-{job_id}"})

    def login(self) -> None:
        ip = self.client_address[0]
        recent = [stamp for stamp in login_failures.get(ip, []) if time.time() - stamp < 600]
        login_failures[ip] = recent
        if len(recent) >= 8:
            self.send_json(429, {"error": "Too many sign-in attempts. Wait a few minutes."})
            return
        data = read_json(self)
        username = clean(data.get("username"), 40)
        password = str(data.get("password") or "")
        with connect() as conn:
            row = conn.execute(
                "SELECT username, salt, password_hash FROM employees WHERE username = ?",
                (username,),
            ).fetchone()
        valid = False
        if row is not None:
            expected = row["password_hash"]
            actual = hash_password(password, bytes.fromhex(row["salt"]))
            valid = hmac.compare_digest(expected, actual)
        if not valid:
            login_failures[ip].append(time.time())
            self.send_json(401, {"error": "That username or password is not right."})
            return
        token = secrets.token_urlsafe(32)
        with connect() as conn:
            conn.execute(
                "INSERT INTO sessions (token, username, expires_at) VALUES (?, ?, ?)",
                (token, username, time.time() + SESSION_HOURS * 3600),
            )
        self.send_json(
            200,
            {"ok": True, "username": username},
            cookie=f"{COOKIE}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={SESSION_HOURS * 3600}",
        )

    def logout(self) -> None:
        token = self.session_token()
        if token:
            with connect() as conn:
                conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        self.send_json(200, {"ok": True}, cookie=f"{COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0")

    def update_status(self, path: str) -> None:
        if not self.current_user():
            self.send_json(401, {"error": "Sign in to update a job."})
            return
        parts = path.strip("/").split("/")
        if len(parts) != 4 or not parts[2].isdigit():
            raise ValueError("Bad job.")
        data = read_json(self)
        status = clean(data.get("status"), 20)
        if status not in STATUSES:
            raise ValueError("Unknown status.")
        job_id = int(parts[2])
        with connect() as conn:
            cur = conn.execute("UPDATE jobs SET status = ? WHERE id = ?", (status, job_id))
            if cur.rowcount == 0:
                self.send_json(404, {"error": "That job is gone."})
                return
        self.send_json(200, {"ok": True, "status": status})

    def current_user(self) -> str | None:
        token = self.session_token()
        if not token:
            return None
        with connect() as conn:
            row = conn.execute(
                "SELECT username, expires_at FROM sessions WHERE token = ?",
                (token,),
            ).fetchone()
            if row is None:
                return None
            if row["expires_at"] < time.time():
                conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                return None
            return row["username"]

    def session_token(self) -> str | None:
        raw = self.headers.get("Cookie")
        if not raw:
            return None
        cookie = SimpleCookie()
        cookie.load(raw)
        morsel = cookie.get(COOKIE)
        return morsel.value if morsel else None

    def send_json(self, status: int, payload: dict, cookie: str | None = None) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)


def main() -> None:
    ensure_store()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Iguana Frontline is at http://{HOST}:{PORT}/")
    print(f"Crew sign-in is at http://{HOST}:{PORT}/employee.html")
    if LOGIN_PATH.exists():
        print(f"Crew login details are in {LOGIN_PATH}")
    server.serve_forever()


if __name__ == "__main__":
    main()
