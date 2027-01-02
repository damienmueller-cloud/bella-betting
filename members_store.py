#!/usr/bin/env python3
"""Bella Betting - encrypted members' card store on the static site (replaces Twilio Sync, 2 Jan 2027).

Twilio account is inactive, so full members' cards are published as AES-256-GCM encrypted files in site/members-data/.
  members-data/keys.json        one wrapped copy of the content key per member (PBKDF2-SHA256 over the member's
                                normalised mobile + joined email, the same login members used before)
  members-data/index.json       encrypted list of card dates
  members-data/cards/<date>.json encrypted card (hidden V4 fields stripped with strip_hidden)
  members.html + assets/members-page.js   decrypt in the browser with WebCrypto.

Secrets stay in the vault (never in site/):
  ../members/members-card-key.json   random 256-bit content key
  ../members/dashboard_data.json     member mobiles + emails (local copy of the Twilio members list, 2 Jan 2027)
"""
import base64, hashlib, json, os, re, secrets
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

HERE = Path(__file__).resolve().parent
VAULT = HERE.parent
SITE_MEMBERS = HERE / "members-data"
KEY_FILE = VAULT / "members" / "members-card-key.json"
MEMBERS_FILE = VAULT / "members" / "dashboard_data.json"
ITERATIONS = 600000
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def b64(b):
    return base64.b64encode(b).decode()


def normalise_au_mobile(raw):
    """Same rules as the old members service (_lib.js normaliseAuMobile)."""
    if not raw:
        return None
    s = re.sub(r"[\s\-().]", "", str(raw))
    if s.startswith("00"):
        s = "+" + s[2:]
    if re.fullmatch(r"04\d{8}", s):
        s = "+61" + s[1:]
    elif re.fullmatch(r"614\d{8}", s):
        s = "+" + s
    elif re.fullmatch(r"\+6104\d{8}", s):
        s = "+61" + s[4:]
    return s if re.fullmatch(r"\+614\d{8}", s) else None


def credential(mobile, email):
    m = normalise_au_mobile(mobile)
    e = str(email or "").strip().lower()
    if not m or "@" not in e:
        return None
    return f"{m}|{e}"


def content_key():
    if not KEY_FILE.exists():
        KEY_FILE.write_text(json.dumps({"alg": "AES-256-GCM", "key": b64(secrets.token_bytes(32)),
                                        "created": "2027-01-02", "note": "Bella Betting members' card content key. Keep private."}) + "\n")
        os.chmod(KEY_FILE, 0o600)
    return base64.b64decode(json.loads(KEY_FILE.read_text())["key"])


def _write_if_changed(path, obj):
    text = json.dumps(obj, ensure_ascii=False, indent=1) + "\n"
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)
    return True


def encrypt(key, obj, aad):
    iv = secrets.token_bytes(12)
    pt = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ct = AESGCM(key).encrypt(iv, pt, aad.encode())
    return {"v": 1, "alg": "A256GCM", "iv": b64(iv), "ct": b64(ct)}


def decrypt(key, blob, aad):
    return json.loads(AESGCM(key).decrypt(base64.b64decode(blob["iv"]), base64.b64decode(blob["ct"]), aad.encode()))


def build_keys(key):
    members = json.loads(MEMBERS_FILE.read_text()).get("members", [])
    wraps, skipped = [], 0
    for m in members:
        if "cancel" in str(m.get("status", "")).lower() or "cancel" in str(m.get("flags", "")).lower():
            continue
        cred = credential(m.get("mobile"), m.get("email"))
        if not cred:
            skipped += 1
            continue
        salt = secrets.token_bytes(16)
        kek = hashlib.pbkdf2_hmac("sha256", cred.encode(), salt, ITERATIONS, 32)
        iv = secrets.token_bytes(12)
        wraps.append({"salt": b64(salt), "iv": b64(iv), "ct": b64(AESGCM(kek).encrypt(iv, key, b"bella-members-key"))})
    if not wraps:
        raise RuntimeError("no usable member credentials in dashboard_data.json")
    return {"v": 1, "kdf": "PBKDF2-SHA256", "iterations": ITERATIONS, "wrap": "A256GCM", "keys": wraps}, len(wraps), skipped


def unwrap_with(mobile, email, keys_doc):
    cred = credential(mobile, email)
    if not cred:
        return None
    for w in keys_doc["keys"]:
        kek = hashlib.pbkdf2_hmac("sha256", cred.encode(), base64.b64decode(w["salt"]), keys_doc["iterations"], 32)
        try:
            return AESGCM(kek).decrypt(base64.b64decode(w["iv"]), base64.b64decode(w["ct"]), b"bella-members-key")
        except Exception:
            continue
    return None


def publish(cards_dir, manifest, strip_hidden):
    """Write the encrypted members store. Rewrites keys.json only when the member list changed."""
    key = content_key()
    SITE_MEMBERS.mkdir(parents=True, exist_ok=True)
    (SITE_MEMBERS / "cards").mkdir(exist_ok=True)
    # keys: keep existing wraps if they still unwrap to the current key for every current member
    kp = SITE_MEMBERS / "keys.json"
    members = [m for m in json.loads(MEMBERS_FILE.read_text()).get("members", [])
               if "cancel" not in (str(m.get("status", "")) + str(m.get("flags", ""))).lower() and credential(m.get("mobile"), m.get("email"))]
    fresh = True
    if kp.exists():
        try:
            kd = json.loads(kp.read_text())
            fresh = len(kd.get("keys", [])) != len(members) or any(unwrap_with(m.get("mobile"), m.get("email"), kd) != key for m in members)
        except Exception:
            fresh = True
    n = len(members)
    if fresh:
        kd, n, skipped = build_keys(key)
        _write_if_changed(kp, kd)
    dates = []
    for date in manifest["dates"]:
        card = strip_hidden(json.loads((Path(cards_dir) / f"{date}.json").read_text(encoding="utf-8")))
        p = SITE_MEMBERS / "cards" / f"{date}.json"
        # re-encrypt only if the decrypted content differs (random IVs would otherwise churn git every run)
        same = False
        if p.exists():
            try:
                same = decrypt(key, json.loads(p.read_text()), f"card:{date}") == card
            except Exception:
                same = False
        if not same:
            _write_if_changed(p, encrypt(key, card, f"card:{date}"))
        dates.append(date)
    # drop encrypted cards whose private card no longer exists
    for p in (SITE_MEMBERS / "cards").glob("*.json"):
        if p.stem not in dates:
            p.unlink()
    idx = {"generated_at": manifest.get("generated_at"), "dates": dates,
           "days": [{k: d.get(k) for k in ("date", "selections", "results_recorded")} for d in manifest.get("days", [])]}
    ip = SITE_MEMBERS / "index.json"
    same = False
    if ip.exists():
        try:
            prev = decrypt(key, json.loads(ip.read_text()), "index")
            same = prev.get("dates") == idx["dates"] and prev.get("days") == idx["days"]
        except Exception:
            same = False
    if not same:
        _write_if_changed(ip, encrypt(key, idx, "index"))
    return n
