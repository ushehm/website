/* ============================================================================
 *  sync-client.js — Study Room 雲端同步（Cloudflare Worker + R2）
 * ----------------------------------------------------------------------------
 *  在全域提供 window.StudySync：
 *    isLoggedIn()       是否有未過期 token
 *    login(password)    → { ok, error }
 *    logout()
 *    fetchLog()         → { ok, logs, error, updatedAt }
 *    saveLog(logs)      → { ok, error }
 *    fetchRecords(date) → { ok, records, error }（自訂任務文字紀錄，可選日期）
 *    uploadProof(blob, opts) → POST /proofs/upload（相片憑證 raw JPEG，可選 note／source）
 *
 *  token 存 localStorage（只存 token，唔存密碼）。
 *  API base URL 由 data.js 的 studyRoom.syncApiUrl 設定。
 * ========================================================================== */
(function () {
  'use strict';

  const D = (typeof SITE_DATA !== 'undefined') ? SITE_DATA : null;
  const CFG = (D && D.studyRoom) || {};
  const API = (CFG.syncApiUrl || '').replace(/\/$/, '');
  const TOKEN_KEY = 'ciallo:studySync:token';

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function setToken(t) {
    try { localStorage.setItem(TOKEN_KEY, t); } catch (e) { /* 忽略 */ }
  }
  function clearToken() {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* 忽略 */ }
  }

  /* 通知其他模組（例如任務欄雲端同步）登入狀態改變 */
  function emitAuthChange(loggedIn) {
    try { document.dispatchEvent(new CustomEvent('ciallo:studysync-changed', { detail: { loggedIn: !!loggedIn } })); }
    catch (e) { /* 忽略 */ }
  }

  async function req(path, options) {
    if (!API) return { ok: false, error: '未設定同步 API 網址' };
    const opts = Object.assign({}, options || {});
    opts.headers = Object.assign({}, opts.headers || {});
    const token = getToken();
    if (token) opts.headers['Authorization'] = 'Bearer ' + token;

    let res;
    try {
      res = await fetch(API + path, opts);
    } catch (e) {
      return { ok: false, error: '連唔到雲端（網絡或用緊 file:// 開啟？）' };
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* 忽略 */ }
    if (!res.ok) {
      return { ok: false, error: (data && data.error) || ('HTTP ' + res.status), status: res.status };
    }
    return Object.assign({ ok: true }, data || {});
  }

  const StudySync = {
    isLoggedIn: function () { return !!getToken(); },

    login: async function (password) {
      clearToken();
      const r = await req('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password })
      });
      if (!r.ok) return r;
      if (!r.token) return { ok: false, error: '伺服器沒有回傳 token' };
      setToken(r.token);
      emitAuthChange(true);
      return { ok: true };
    },

    logout: function () { clearToken(); emitAuthChange(false); },

    fetchLog: async function () {
      const r = await req('/data', { method: 'GET' });
      if (!r.ok) return r;
      return { ok: true, logs: Array.isArray(r.logs) ? r.logs : [], updatedAt: r.updatedAt || null };
    },

    saveLog: async function (logs) {
      return req('/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logs: logs })
      });
    },

    /* 自訂任務文字紀錄（可按日期 YYYY-MM-DD 篩選；需要登入 token）*/
    fetchRecords: async function (date) {
      const q = '?limit=500' + (date ? '&date=' + encodeURIComponent(date) : '');
      const r = await req('/records' + q, { method: 'GET' });
      if (!r.ok) return r;
      return { ok: true, records: Array.isArray(r.records) ? r.records : [] };
    },

    /* 相片憑證上傳（raw JPEG；opts.note 打字說明、opts.source 來源例如 manual-timer）*/
    uploadProof: async function (blob, opts) {
      opts = opts || {};
      const headers = { 'Content-Type': 'image/jpeg' };
      if (opts.note) headers['X-Proof-Note'] = encodeURIComponent(String(opts.note));
      if (opts.source) headers['X-Proof-Source'] = String(opts.source);
      return req('/proofs/upload', { method: 'POST', headers: headers, body: blob });
    },

    /* 通用 key-value 存取（白名單 key）*/
    fetchSpecific: async function (key) {
      return req('/store?key=' + encodeURIComponent(key), { method: 'GET' });
    },

    saveSpecific: async function (key, data) {
      return req('/store?key=' + encodeURIComponent(key), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    }
  };

  window.StudySync = StudySync;
})();
