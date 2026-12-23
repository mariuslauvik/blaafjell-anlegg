// De andre spillerne i flerspiller: en figur når de går til fots, og et navneskilt som synes gjennom trær og terreng uansett hvor de er.
import * as THREE from 'three';
import { Person } from './person.js';

const COLORS = ['#2f7bff', '#3fbf5a', '#c04bd6', '#e8483b'];
function tag() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false }));
  s.scale.set(.24, .045, 1); s.renderOrder = 999; return { s, c, tex, text: '' };
}
export class Others {
  constructor(world, scene) { Object.assign(this, { w: world, scene, list: new Map() }); }
  // players: [{ id, name, u: maskinen spilleren sitter i eller null, p: [x, y, z], yaw, sp }]
  set(players) {
    for (const [id, o] of this.list) if (!players.some(p => p.id === id)) { this.scene.remove(o.man.root, o.tag.s); o.tag.tex.dispose(); o.tag.s.material.dispose(); this.list.delete(id); }
    for (const p of players) {
      let o = this.list.get(p.id);
      if (!o) {
        const col = COLORS[p.id % COLORS.length], man = new Person(this.w); man.root.children[0].material.color.set(col); for (const a of man.arms) a.material.color.set(col);
        o = { man, tag: tag(), col, at: new THREE.Vector3().fromArray(p.p) }; man.root.position.copy(o.at); this.scene.add(o.tag.s); this.list.set(p.id, o);
      }
      o.p = p;
    }
  }
  taken(uid) { for (const o of this.list.values()) if (o.p.u != null && o.p.u === uid) return o.p.name; return null; }
  update(dt, me) {
    const k = 1 - Math.exp(-dt * 10);
    for (const o of this.list.values()) {
      const { p, man, tag: t } = o, m = p.u == null ? null : this.w.machines.find(x => x.uid === p.u), r = man.root; r.visible = !m;
      if (m) { o.at.set(m.x, m.y, m.z); r.position.copy(o.at); }
      else {
        t.v ??= new THREE.Vector3(); t.v.fromArray(p.p); if (r.position.distanceToSquared(t.v) > 100) r.position.copy(t.v); else r.position.lerp(t.v, k); o.at.copy(r.position);
        r.rotation.y += Math.atan2(Math.sin(p.yaw - r.rotation.y), Math.cos(p.yaw - r.rotation.y)) * k;
        man.phase += dt * p.sp * 2.6; const sw = Math.sin(man.phase) * Math.min(1, p.sp / 2.5) * .7;
        man.legs[0].rotation.x = sw; man.legs[1].rotation.x = -sw; man.arms[0].rotation.x = -sw * .8; man.arms[1].rotation.x = sw * .8;
      }
      t.s.position.copy(o.at); t.s.position.y += m ? 5.2 * (m.k ?? 1) : 2.7;
      const text = `${p.name}  ${Math.round(Math.hypot(o.at.x - me.x, o.at.z - me.z))} m`;
      if (text !== t.text) {
        t.text = text; const g = t.c.getContext('2d'); g.clearRect(0, 0, 512, 96); g.font = '700 52px Barlow, sans-serif'; const wd = Math.min(500, g.measureText(text).width + 48);
        g.fillStyle = o.col; g.beginPath(); g.roundRect(256 - wd / 2, 6, wd, 84, 16); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 50, 470); t.tex.needsUpdate = true;
      }
    }
  }
}
