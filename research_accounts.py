"""Local notebook accounts; not intended for public deployment."""
import hashlib
import hmac
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from uuid import uuid4
from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field

COOKIE = "research_session"
TTL = 12 * 3600

class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=12, max_length=256)

def digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1)

def install_accounts(app: FastAPI, root: Path):
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    def connect():
        db = sqlite3.connect(root / "accounts.sqlite3")
        db.execute("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE, salt BLOB, password BLOB)")
        db.execute("CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT, expires INTEGER)")
        return db

    def token_hash(token):
        return hashlib.sha256(token.encode()).hexdigest()

    def current(request: Request):
        token = request.cookies.get(COOKIE, "")
        if not token or len(token)>128:
            return None
        with closing(connect()) as db:
            row = db.execute("SELECT user_id FROM sessions WHERE token=? AND expires>?", (token_hash(token), int(time.time()))).fetchone()
        return row[0] if row else None

    @app.post("/account/register", status_code=201)
    def register(data: Credentials):
        salt = secrets.token_bytes(16)
        try:
            with closing(connect()) as db, db:
                db.execute("INSERT INTO users VALUES (?,?,?,?)", (uuid4().hex, data.username.lower(), salt, digest(data.password,salt)))
        except sqlite3.IntegrityError:
            raise HTTPException(409,"Username unavailable")
        return {"registered":True}

    @app.post("/account/login")
    def login(data: Credentials, response: Response, request: Request):
        with closing(connect()) as db, db:
            row = db.execute("SELECT id,salt,password FROM users WHERE username=?", (data.username.lower(),)).fetchone()
            calculated = digest(data.password, row[1] if row else bytes(16))
            if not row or not hmac.compare_digest(calculated,row[2]):
                raise HTTPException(401,"Invalid credentials")
            token = secrets.token_urlsafe(32)
            db.execute("DELETE FROM sessions WHERE expires<=? OR token=?", (int(time.time()),token_hash(request.cookies.get(COOKIE,""))))
            db.execute("INSERT INTO sessions VALUES (?,?,?)",(token_hash(token),row[0],int(time.time())+TTL))
        response.set_cookie(COOKIE,token,httponly=True,samesite="strict",max_age=TTL,secure=request.url.scheme=="https")
        return {"authenticated":True}

    @app.post("/account/logout")
    def logout(request: Request,response: Response):
        with closing(connect()) as db, db:
            db.execute("DELETE FROM sessions WHERE token=?",(token_hash(request.cookies.get(COOKIE,"")),))
        response.delete_cookie(COOKIE)
        return {"authenticated":False}

    return current
