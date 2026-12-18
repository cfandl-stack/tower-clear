import { Peer } from 'peerjs';

const PREFIX = 'towerclear-v1-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

// Peer-to-Peer-Verbindung über WebRTC. PeerJS-Cloud dient nur zur Vermittlung.
export class Net {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.isHost = false;
    this.code = null;
    this.handlers = {};
  }

  on(ev, fn) { this.handlers[ev] = fn; }
  emit(ev, ...a) { if (this.handlers[ev]) this.handlers[ev](...a); }

  host(tries = 0) {
    this.isHost = true;
    this.code = randomCode();
    this.peer = new Peer(PREFIX + this.code, { debug: 1 });
    this.peer.on('open', () => this.emit('ready', this.code));
    this.peer.on('connection', (c) => {
      if (this.conn && this.conn.open) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); }); return; }
      this.setup(c);
    });
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && tries < 5) { this.peer.destroy(); this.host(tries + 1); return; }
      this.emit('error', e);
    });
    this.peer.on('disconnected', () => { if (this.peer && !this.peer.destroyed) this.peer.reconnect(); });
  }

  join(code) {
    this.isHost = false;
    this.code = code.toUpperCase().trim();
    this.peer = new Peer({ debug: 1 });
    this.peer.on('open', () => {
      const c = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      this.setup(c);
    });
    this.peer.on('error', (e) => this.emit('error', e));
  }

  setup(c) {
    this.conn = c;
    c.on('open', () => this.emit('connected'));
    c.on('data', (d) => {
      if (d && d.t === 'full') { this.emit('error', { type: 'full' }); return; }
      this.emit('msg', d);
    });
    c.on('close', () => { if (this.conn === c) { this.conn = null; this.emit('disconnected'); } });
    c.on('error', (e) => this.emit('error', e));
  }

  get connected() { return !!(this.conn && this.conn.open); }

  send(t, d) {
    if (this.conn && this.conn.open) {
      try { this.conn.send({ t, d }); } catch (e) { console.warn('send failed', e); }
    }
  }

  destroy() {
    this.handlers = {};
    try { if (this.conn) this.conn.close(); } catch (e) { /* ignorieren */ }
    try { if (this.peer) this.peer.destroy(); } catch (e) { /* ignorieren */ }
    this.conn = null; this.peer = null;
  }
}
