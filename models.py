"""
models.py — Kairo Redeem database models
"""
from flask_sqlalchemy import SQLAlchemy
from flask_login import UserMixin
from datetime import datetime, timedelta
import secrets
import string
import os

db = SQLAlchemy()


class User(UserMixin, db.Model):
    __tablename__ = "users"

    id          = db.Column(db.Integer, primary_key=True)
    google_id   = db.Column(db.String(100), unique=True, nullable=False)
    email       = db.Column(db.String(200), unique=True, nullable=False)
    name        = db.Column(db.String(200))
    avatar_url  = db.Column(db.String(500))
    is_admin    = db.Column(db.Boolean, default=False)
    created_at  = db.Column(db.DateTime, default=datetime.utcnow)

    keys = db.relationship("Key", backref="user", foreign_keys="Key.redeemed_by_id", lazy=True)

    @property
    def is_owner(self):
        owner_emails = [e.strip() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()]
        return self.email in owner_emails

    def to_dict(self):
        return {
            "id":         self.id,
            "email":      self.email,
            "name":       self.name,
            "avatar_url": self.avatar_url,
            "is_admin":   self.is_admin,
            "is_owner":   self.is_owner,
        }


class CookiePool(db.Model):
    __tablename__ = "cookies_pool"

    id                = db.Column(db.Integer, primary_key=True)
    netflix_id        = db.Column(db.String(1000), unique=True, nullable=False)
    secure_netflix_id = db.Column(db.String(1000))
    nfvdid            = db.Column(db.String(1000))
    optanon_consent   = db.Column(db.Text)
    is_valid          = db.Column(db.Boolean, default=True)
    added_at          = db.Column(db.DateTime, default=datetime.utcnow)
    last_checked_at   = db.Column(db.DateTime)

    keys = db.relationship("Key", backref="cookie", lazy=True)

    def to_cookie_dict(self):
        """Return as dict compatible with generate_nftoken()."""
        d = {"NetflixId": self.netflix_id}
        if self.secure_netflix_id:
            d["SecureNetflixId"] = self.secure_netflix_id
        if self.nfvdid:
            d["nfvdid"] = self.nfvdid
        if self.optanon_consent:
            d["OptanonConsent"] = self.optanon_consent
        return d


class Key(db.Model):
    __tablename__ = "keys"

    id              = db.Column(db.Integer, primary_key=True)
    key_code        = db.Column(db.String(50), unique=True, nullable=False)
    created_at      = db.Column(db.DateTime, default=datetime.utcnow)
    redeemed_at     = db.Column(db.DateTime)
    redeemed_by_id  = db.Column(db.Integer, db.ForeignKey("users.id"))
    cookie_id       = db.Column(db.Integer, db.ForeignKey("cookies_pool.id"))
    is_revoked      = db.Column(db.Boolean, default=False)
    # NULL = lifetime (never expires). Otherwise the key is auto-revoked once
    # this timestamp passes (see sweep_expired_keys in app.py).
    expires_at      = db.Column(db.DateTime, nullable=True)

    @property
    def is_lifetime(self):
        return self.expires_at is None

    @property
    def is_expired(self):
        return self.expires_at is not None and self.expires_at <= datetime.utcnow()

    @property
    def is_available(self):
        return not self.is_revoked and self.redeemed_by_id is None and not self.is_expired

    @property
    def is_redeemed(self):
        return self.redeemed_by_id is not None and not self.is_revoked

    def to_dict(self, include_user=False):
        seconds_remaining = None
        if self.expires_at is not None:
            seconds_remaining = max(0, int((self.expires_at - datetime.utcnow()).total_seconds()))

        d = {
            "id":                 self.id,
            "key_code":           self.key_code,
            "created_at":         self.created_at.isoformat() if self.created_at else None,
            "redeemed_at":        self.redeemed_at.isoformat() if self.redeemed_at else None,
            "is_revoked":         self.is_revoked,
            "is_available":       self.is_available,
            "cookie_valid":       self.cookie.is_valid if self.cookie else False,
            # Append "Z": we store naive UTC datetimes, but a bare isoformat()
            # string (no offset) gets parsed by JS Date() as LOCAL time, which
            # desyncs the client-side countdown by the viewer's UTC offset.
            "expires_at":         (self.expires_at.isoformat() + "Z") if self.expires_at else None,
            "is_lifetime":        self.is_lifetime,
            "seconds_remaining":  seconds_remaining,
        }
        if include_user and self.user:
            d["user_email"] = self.user.email
            d["user_name"]  = self.user.name
        return d


# ── Helpers ────────────────────────────────────────────────────────────────────

def generate_key_code() -> str:
    """Generate a key in format KAIRO-XXXX-XXXX-XXXX (no ambiguous chars)."""
    chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I
    parts = ["".join(secrets.choice(chars) for _ in range(4)) for _ in range(3)]
    return f"KAIRO-{'-'.join(parts)}"


# Allowed duration units for key expiry management (admin panel).
DURATION_UNITS = ("hours", "days", "months")


def duration_to_timedelta(unit: str, amount) -> timedelta:
    """Convert an admin-picked (unit, amount) pair into a timedelta.

    Months are approximated as 30 days each — good enough for access-key
    durations and avoids pulling in a calendar-math dependency.
    """
    try:
        amount = int(amount)
    except (TypeError, ValueError):
        raise ValueError("amount non valido")
    if amount < 1:
        raise ValueError("amount deve essere almeno 1")

    if unit == "hours":
        return timedelta(hours=amount)
    if unit == "days":
        return timedelta(days=amount)
    if unit == "months":
        return timedelta(days=30 * amount)
    raise ValueError("unit non valida")


def sweep_expired_keys() -> int:
    """Soft-revoke any key whose expiry has passed.

    Expired keys are marked is_revoked=True (not deleted) so they vanish from
    the available pool and from the owner's dashboard, while admins keep the
    history in the keys table. Returns the number of keys swept.
    """
    now = datetime.utcnow()
    expired = Key.query.filter(
        Key.expires_at.isnot(None),
        Key.expires_at <= now,
        Key.is_revoked == False,
    ).all()
    for k in expired:
        k.is_revoked = True
    if expired:
        db.session.commit()
    return len(expired)


def get_valid_cookie_for_key(key: Key) -> CookiePool | None:
    """
    Return a valid cookie for this key.
    If the current cookie is invalid/missing, rotate to a fresh one from the pool.
    """
    if key.cookie and key.cookie.is_valid:
        return key.cookie

    old_cookie = key.cookie
    if old_cookie:
        old_cookie.is_valid = False

    # 1. Try to find a valid cookie that isn't assigned to another active key
    used_ids = db.session.query(Key.cookie_id).filter(
        Key.cookie_id.isnot(None),
        Key.id != key.id,
        Key.is_revoked == False,
    ).subquery()

    fresh = CookiePool.query.filter(
        CookiePool.is_valid == True,
        ~CookiePool.id.in_(used_ids),
    ).first()

    # 2. If none unused, fallback to any valid cookie in the pool
    if not fresh:
        fresh = CookiePool.query.filter(CookiePool.is_valid == True).first()

    # 3. Auto-recovery: If all cookies in pool were marked invalid by previous bug, resurrect to re-test
    if not fresh:
        fresh = CookiePool.query.first()
        if fresh:
            fresh.is_valid = True

    if fresh:
        key.cookie_id = fresh.id
        fresh.is_valid = True
        db.session.commit()
        return fresh

    return None

