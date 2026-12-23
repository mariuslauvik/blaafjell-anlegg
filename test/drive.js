// Lastes i nettleseren for å prøvekjøre maskinene automatisk: await import('/test/drive.js')
const b = blaafjell, w = b.world;
export const run = (s, each) => { for (let i = 0; i < s * 30; i++) { each?.(); b.step(1 / 30); b.moveCamera(1 / 30); } };
export const put = (m, x, z, yaw) => { m.place(x, z, yaw); for (let i = 0; i < 40; i++) m.step(1 / 60, { thr: 0, steer: 0, lift: 0, active: false }); };
export const set = (...k) => { b.keys.clear(); k.forEach(c => b.keys.add(c)); };
export function go(m, pts, tol = 3, limit = 90, extra = [], vmax = 99) {
  let t = 0;
  for (const [x, z] of pts) {
    let stop = false;
    while (!stop && t < limit) {
      const a = Math.atan2(x - m.x, z - m.z), d = Math.atan2(Math.sin(a - m.yaw), Math.cos(a - m.yaw)), k = [...extra];
      if ((Math.abs(d) < 1 || m === w.truck) && m.speed < vmax) k.push('KeyW');
      if (d > .06) k.push('KeyA'); if (d < -.06) k.push('KeyD');
      set(...k); run(1 / 30); t += 1 / 30; stop = Math.hypot(x - m.x, z - m.z) < tol;
    }
  }
  set(); return { sek: +t.toFixed(1), x: +m.x.toFixed(1), z: +m.z.toFixed(1), y: +m.y.toFixed(1), opp: +m.body.dir({ x: 0, y: 1, z: 0 }, m.body.pos.clone()).y.toFixed(2), slope: +m.slope.toFixed(2), msg: document.querySelector('#msg').textContent };
}
