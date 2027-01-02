/* Bella Betting members' page: decrypts the members' cards in the browser (WebCrypto).
   Login = the member's mobile + the email they joined with (same as the old members login). */
(function () {
  "use strict";
  var KEY_STORE = "bb_members_key_v1";
  var root, meta;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function b64ToBytes(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function bytesToB64(buf) { var a = new Uint8Array(buf), s = ""; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); });
  }
  function fmtDate(iso) {
    var p = iso.split("-").map(Number);
    return new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)));
  }
  function fmt12(hhmm) {
    var m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
    if (!m) return esc(hhmm || "");
    var h = +m[1], ap = h >= 12 ? "pm" : "am";
    h = h % 12 || 12;
    return h + ":" + m[2] + ap;
  }
  function minusHour(hhmm) {
    var m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
    if (!m) return hhmm;
    return ((+m[1] + 23) % 24) + ":" + m[2];
  }
  // Damien's rule: times are shown in AEST (Brisbane). Cards carry start_time_aest; older cards only Sydney time.
  function aestTime(x) { return x.start_time_aest || minusHour(x.start_time_aedt); }

  function normaliseAuMobile(raw) {
    var s = String(raw || "").replace(/[\s\-().]/g, "");
    if (s.indexOf("00") === 0) s = "+" + s.slice(2);
    if (/^04\d{8}$/.test(s)) s = "+61" + s.slice(1);
    else if (/^614\d{8}$/.test(s)) s = "+" + s;
    else if (/^\+6104\d{8}$/.test(s)) s = "+61" + s.slice(4);
    return /^\+614\d{8}$/.test(s) ? s : null;
  }

  function storedKey() { try { return localStorage.getItem(KEY_STORE) || ""; } catch (e) { return ""; } }
  function saveKey(b) { try { b ? localStorage.setItem(KEY_STORE, b) : localStorage.removeItem(KEY_STORE); } catch (e) {} }

  function importKey(raw) { return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]); }
  function decryptJSON(key, blob, aad) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(blob.iv), additionalData: new TextEncoder().encode(aad) }, key, b64ToBytes(blob.ct))
      .then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }

  function unlock(mobile, email) {
    var m = normaliseAuMobile(mobile), e = String(email || "").trim().toLowerCase();
    if (!m || e.indexOf("@") === -1) return Promise.resolve(null);
    var cred = new TextEncoder().encode(m + "|" + e);
    return getJSON("members-data/keys.json").then(function (doc) {
      return crypto.subtle.importKey("raw", cred, "PBKDF2", false, ["deriveKey"]).then(function (base) {
        var found = null;
        return (doc.keys || []).reduce(function (chain, w) {
          return chain.then(function () {
            if (found) return null;
            return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64ToBytes(w.salt), iterations: doc.iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"])
              .then(function (kek) {
                return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(w.iv), additionalData: new TextEncoder().encode("bella-members-key") }, kek, b64ToBytes(w.ct));
              })
              .then(function (raw) { found = raw; }, function () { return null; });
          });
        }, Promise.resolve()).then(function () { return found; });
      });
    });
  }

  function loginForm(note) {
    root.innerHTML = '<section class="card"><h2>Members: log in</h2>' +
      '<p>Use the same mobile number and email you joined with.</p>' +
      '<form id="m-form" class="mlogin" novalidate>' +
      '<label for="m-mobile">Your mobile number</label><input id="m-mobile" name="mobile" type="tel" inputmode="tel" autocomplete="tel" placeholder="04xx xxx xxx" required>' +
      '<label for="m-email">The email you joined with</label><input id="m-email" name="email" type="email" autocomplete="email" required>' +
      '<p><button class="btn" type="submit" id="m-btn">Log in</button></p>' +
      '<p id="m-msg" class="small" role="status" aria-live="polite">' + esc(note || "") + '</p></form>' +
      '<p class="small muted">You stay logged in on this device. Our full record, wins and losses, is public on the <a href="results.html">Results</a> page.</p></section>';
    meta.textContent = "";
    var form = document.getElementById("m-form"), msg = document.getElementById("m-msg"), btn = document.getElementById("m-btn");
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      btn.disabled = true; msg.textContent = "Checking… this can take a few seconds.";
      unlock(form.mobile.value, form.email.value).then(function (raw) {
        btn.disabled = false;
        if (!raw) { msg.textContent = "That mobile and email don’t match a membership. Check both and try again."; return; }
        saveKey(bytesToB64(raw));
        showCards(raw);
      }).catch(function () { btn.disabled = false; msg.textContent = "Sorry, the page couldn’t load just now. Please refresh and try again."; });
    });
  }

  function resultText(x) {
    var r = x && x.result;
    if (!r || !r.outcome) return "";
    var o = String(r.outcome).toLowerCase();
    if (o === "won") return '<span class="mres-won">Won' + (r.settled_odds ? " at $" + Number(r.settled_odds).toFixed(2) : "") + "</span>";
    if (o === "placed") return '<span class="mres-won">Placed</span>';
    if (o === "scratched") return "Scratched (no bet)";
    if (o === "lost") return '<span class="mres-lost">Lost</span>';
    return esc(r.outcome);
  }
  function betWord(x, kind) {
    var b = String(x.bet_type || x.market || (kind === "roughie" ? "win" : "")).toLowerCase();
    if (/each/.test(b)) return "EACH-WAY";
    if (/place/.test(b)) return "PLACE";
    if (/win/.test(b) || kind !== "sport") return "WIN";
    return esc(x.market || "").toUpperCase();
  }
  function horseName(x) { return x.horse || String(x.selection || "").replace(/ \(.*$/, ""); }
  function raceLabel(x) {
    var meet = x.meeting || String(x.event || "").split(/ \(| –/)[0];
    var m = /Race (\d+)/i.exec(x.event || "");
    return "<b>" + esc(String(meet).toUpperCase()) + "</b>" + (m ? " Race " + m[1] : "");
  }
  function oddsText(x, kind) {
    if (kind === "roughie") return x.win_odds != null ? "$" + esc(x.win_odds) : "";
    return x.best_odds ? esc(x.best_odds) : "";
  }

  function renderCard(day, date, dates) {
    var items = [];
    (day.selections || []).forEach(function (x) { items.push({ x: x, kind: "race" }); });
    (day.sports || []).forEach(function (x) { items.push({ x: x, kind: "sport" }); });
    (day.roughies || []).forEach(function (x) { items.push({ x: x, kind: "roughie" }); });
    items.sort(function (a, b) { return String(aestTime(a.x) || "").localeCompare(String(aestTime(b.x) || "")); });
    var h = '<div class="mdates"><label for="m-date"><b>Day:</b></label><select id="m-date">';
    dates.forEach(function (d) { h += '<option value="' + esc(d) + '"' + (d === date ? " selected" : "") + ">" + esc(fmtDate(d)) + "</option>"; });
    h += '</select> <a href="#" id="m-logout">Log out</a></div>';
    h += '<section class="card"><h2>' + esc(fmtDate(date)) + "</h2>";
    if (!items.length) {
      h += '<p class="simple-none">No bets from us this day. That’s OK – sometimes nothing is good enough.</p>';
    } else {
      h += '<p class="small muted">In race-time order. Times are AEST (Brisbane).</p><ol class="mlist">';
      items.forEach(function (it) {
        var x = it.x, no = x.saddlecloth != null ? x.saddlecloth : x.tab_no;
        var where = it.kind === "sport" ? "<b>" + esc(x.event) + "</b>" : raceLabel(x) + " · " + fmt12(aestTime(x)) + " AEST";
        var res = resultText(x);
        h += "<li>" + where + " — <b>" + (no != null && no !== "" ? "#" + esc(no) + " " : "") + esc(String(horseName(x)).toUpperCase()) + "</b> — <b>" + betWord(x, it.kind) + "</b>" +
          '<span class="sub">' + esc(x.simple_confidence || x.confidence || "") + (x.best_pick ? " · Best pick" : "") + (oddsText(x, it.kind) ? " · Odds " + oddsText(x, it.kind) : "") + (res ? " · Result: " + res : "") + "</span></li>";
      });
      h += "</ol>";
    }
    var multis = day.multis || (day.multi ? [day.multi] : []);
    if (multis.length) {
      h += '<h3>Multi <span class="muted">(higher risk)</span></h3><ul class="mlist">';
      multis.forEach(function (mu) {
        var legs = (mu.legs || []).map(function (l) { return "#" + esc(l.saddlecloth) + " " + esc(String(l.horse || "").toUpperCase()) + " (" + esc(String(l.meeting || "").toUpperCase()) + " R" + esc(l.race) + ")"; }).join(" + ");
        var res = resultText(mu);
        h += "<li><b>MULTI</b> — " + legs + (mu.combined_odds ? " — about $" + esc(mu.combined_odds) : "") + '<span class="sub">Every leg must win.' + (res ? " Result: " + res : "") + "</span></li>";
      });
      h += "</ul>";
    }
    h += '<p class="simple-key"><strong>Win</strong> = your pick must come first. <strong>Each-way</strong> = a win bet and a place bet together (two bets).</p></section>';
    root.innerHTML = h;
    meta.textContent = "";
    document.getElementById("m-date").addEventListener("change", function (ev) {
      var d = ev.target.value;
      history.replaceState(null, "", "members.html?date=" + d);
      loadDay(window.__bbKey, d);
    });
    document.getElementById("m-logout").addEventListener("click", function (ev) { ev.preventDefault(); saveKey(""); window.__bbKey = null; loginForm("You are logged out."); });
  }

  function loadDay(key, wanted) {
    return getJSON("members-data/index.json").then(function (blob) { return decryptJSON(key, blob, "index"); }).then(function (idx) {
      var dates = idx.dates || [];
      if (!dates.length) { root.innerHTML = "<p>No tips published yet.</p>"; return; }
      var date = wanted && dates.indexOf(wanted) !== -1 ? wanted : dates[0];
      return getJSON("members-data/cards/" + date + ".json").then(function (blob) { return decryptJSON(key, blob, "card:" + date); })
        .then(function (day) { renderCard(day, date, dates); });
    });
  }

  function showCards(raw) {
    importKey(raw).then(function (key) {
      window.__bbKey = key;
      var m = /[?&]date=(\d{4}-\d{2}-\d{2})/.exec(location.search);
      return loadDay(key, m ? m[1] : null);
    }).catch(function () { saveKey(""); loginForm("Please log in again."); });
  }

  document.addEventListener("DOMContentLoaded", function () {
    root = document.getElementById("m-root"); meta = document.getElementById("m-meta");
    if (!window.crypto || !crypto.subtle) { root.innerHTML = "<p>This browser can’t open the members’ tips. Please try a newer browser.</p>"; return; }
    var s = storedKey();
    if (s) { try { showCards(b64ToBytes(s).buffer); return; } catch (e) { saveKey(""); } }
    loginForm("");
  });
})();
