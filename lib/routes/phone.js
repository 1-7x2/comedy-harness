// The app's side of "Approve from your phone" (lib/phone.js, roadmap Later 1). These routes are on the app's own
// port (localhost, with the x-comedy header like every other); the phone talks to the bridge's separate LAN port.
//   GET  /api/phone                       on or off, the port, this PC's addresses, paired phones, a live pairing code
//   POST /api/phone          { on }       switch it on or off (Settings → Permissions)
//   POST /api/phone/pair                  a new one-time code and QR link (5 minutes)
//   POST /api/phone/devices/remove { id } forget a phone
//   POST /api/phone/devices/rename { id, name }   the name it is listed under
//   POST /api/phone/asks     { id, sessionId, chatTitle, tool, summary }   an approval card is waiting
//   GET  /api/phone/asks/<id>             its answer from a phone, if any
//   DELETE /api/phone/asks/<id>           answered in the app (or the turn ended)
export function createPhoneRoutes({ phone, getSettings, saveSettings, sync, send, readBody }) {
  return async function handlePhoneRoutes(req, res, url) {
    const p = url.pathname;
    if (!p.startsWith('/api/phone')) return false;
    const m = req.method;
    if (p === '/api/phone' && m === 'GET') return send(res, 200, phone.status());
    if (p === '/api/phone' && m === 'POST') {
      const b = await readBody(req).catch(() => ({}));
      getSettings().phoneApprovals = b.on === true;
      await saveSettings();
      try { await sync(); } catch (e) { return send(res, 500, { ...phone.status(), error: e.message }); }
      return send(res, 200, getSettings().phoneApprovals ? phone.newPairing() : phone.status());
    }
    if (p === '/api/phone/pair' && m === 'POST') { if (!getSettings().phoneApprovals) return send(res, 409, { error: 'Approve from your phone is off.' }); return send(res, 200, phone.newPairing()); }
    if (p === '/api/phone/devices/remove' && m === 'POST') { const b = await readBody(req).catch(() => ({})); return send(res, 200, phone.removeDevice(String(b.id || ''))); }
    if (p === '/api/phone/devices/rename' && m === 'POST') { const b = await readBody(req).catch(() => ({})); return send(res, 200, phone.renameDevice(String(b.id || ''), b.name)); }
    if (p === '/api/phone/asks' && m === 'POST') {
      if (!getSettings().phoneApprovals) return send(res, 200, { ok: false });
      const b = await readBody(req).catch(() => ({}));
      return send(res, 200, { ok: !!phone.addAsk(b) });
    }
    const am = p.match(/^\/api\/phone\/asks\/([^/]+)$/);
    if (am) {
      const id = decodeURIComponent(am[1]);
      if (m === 'GET') { const a = phone.getAsk(id); return send(res, a ? 200 : 404, a ? { answer: a.answer, by: a.by } : { error: 'unknown' }); }
      if (m === 'DELETE') { phone.removeAsk(id); return send(res, 200, { ok: true }); }
    }
    return false;
  };
}
