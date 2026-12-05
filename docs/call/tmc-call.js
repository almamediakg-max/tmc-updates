// TMC чалуу: студия менен коноктун ортосундагы байланыш (WebRTC + PeerJS сигнал сервери)
// Бул файл TMC 01v'де да, коноктун баракчасында да бирдей колдонулат.
(function (root) {
  'use strict';

  const SIGNAL_HOST = '0.peerjs.com';
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

  // Сигнал: бири-бирин табуу үчүн кыска билдирүүлөр (OFFER / ANSWER / CANDIDATE)
  class Signal {
    constructor(id, onMessage) {
      this.id = id;
      this.onMessage = onMessage;
      this.onState = () => {};
      this.ready = false;
      this.closed = false;
      this.queue = [];
      this.connect();
    }
    connect() {
      if (this.closed) return;
      const token = Math.random().toString(36).slice(2);
      const base = root.TMC_SIGNAL_URL || `wss://${SIGNAL_HOST}/peerjs`;
      const url = `${base}?key=peerjs&id=${encodeURIComponent(this.id)}&token=${token}`;
      let ws;
      try { ws = new WebSocket(url); } catch (e) { this.retry(); return; }
      this.ws = ws;
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.type === 'OPEN') {
          this.ready = true;
          this.onState('open');
          const q = this.queue; this.queue = [];
          q.forEach((x) => this.send(x.type, x.dst, x.payload));
        } else if (m.type === 'ID-TAKEN') {
          this.onState('id-taken');
        } else if (m.type === 'ERROR') {
          this.onState('error', m.payload && m.payload.msg);
        } else if (['OFFER', 'ANSWER', 'CANDIDATE', 'LEAVE', 'EXPIRE'].includes(m.type)) {
          this.onMessage(m);
        }
      };
      ws.onclose = () => { this.ready = false; this.onState('closed'); clearInterval(this.hb); this.retry(); };
      ws.onerror = () => {};
      clearInterval(this.hb);
      this.hb = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'HEARTBEAT' })); }, 5000);
    }
    retry() { if (!this.closed) setTimeout(() => this.connect(), 3000); }
    send(type, dst, payload) {
      if (!this.ready || !this.ws || this.ws.readyState !== 1) { this.queue.push({ type, dst, payload }); return; }
      this.ws.send(JSON.stringify({ type, dst, payload }));
    }
    close() { this.closed = true; clearInterval(this.hb); try { this.ws.close(); } catch {} }
  }

  // Opus'ту студия сапатына коюу: 128 кбит/сек, толук тилке, DTX өчүк
  function hiQualitySdp(sdp) {
    const m = sdp.match(/a=rtpmap:(\d+) opus\/48000/i);
    if (!m) return sdp;
    const pt = m[1];
    const re = new RegExp('a=fmtp:' + pt + ' ([^\\r\\n]*)');
    const extra = 'maxaveragebitrate=128000;stereo=0;sprop-stereo=0;usedtx=0;useinbandfec=1;maxplaybackrate=48000';
    if (re.test(sdp)) return sdp.replace(re, (all, params) => 'a=fmtp:' + pt + ' ' + params.split(';').filter((p) => !/^(maxaveragebitrate|stereo|sprop-stereo|usedtx|useinbandfec|maxplaybackrate)=/.test(p.trim())).concat(extra).join(';'));
    return sdp.replace(/(a=rtpmap:\d+ opus\/48000[^\r\n]*\r?\n)/i, '$1a=fmtp:' + pt + ' ' + extra + '\r\n');
  }

  async function boostSenders(pc) {
    for (const s of pc.getSenders()) {
      if (!s.track || s.track.kind !== 'audio') continue;
      try {
        const p = s.getParameters();
        if (!p.encodings || !p.encodings.length) p.encodings = [{}];
        p.encodings[0].maxBitrate = 128000;
        await s.setParameters(p);
      } catch {}
    }
  }

  function randomId(prefix, n) {
    const a = 'abcdefghijkmnopqrstuvwxyz23456789';
    let s = '';
    for (let i = 0; i < (n || 10); i++) s += a[Math.floor(Math.random() * a.length)];
    return prefix + s;
  }

  root.TmcCall = { Signal, ICE, hiQualitySdp, boostSenders, randomId };
})(typeof window !== 'undefined' ? window : globalThis);
