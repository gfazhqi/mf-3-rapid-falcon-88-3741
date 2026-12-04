// main.js — Starlane Drift, canvas space-exploration loop.
// Draws the galaxy from world.js around a flying ship, lets the player mine
// resources from planets and dodge asteroids, and dock to bank them.

import { makeGalaxy, systemAt } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// Keep the canvas matched to the window; DPR-aware so lines stay crisp.
function resize() {
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const SEED = Number(new URLSearchParams(location.search).get('seed')) || 20261204;
const galaxy = makeGalaxy(SEED, 5);

const ship = {
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  angle: -Math.PI / 2,
  thrust: 0.16,
  maxSpeed: 6.2,
  radius: 12,
  cargo: 0,
  cargoMax: 40,
  hull: 3,
  dockedAt: null,
};

// Spawn in the first system, just inside its outer edge.
ship.x = galaxy.systems[0].originX + galaxy.systems[0].radius;
ship.y = galaxy.systems[0].originY + galaxy.systems[0].radius;

const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase());
  if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
  if (e.key.toLowerCase() === 'e') tryDock();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

// Camera trails the ship with slight lag.
const cam = { x: ship.x, y: ship.y };

let score = 0;
let miningTarget = null;
let miningProgress = 0;
let toast = { text: '', t: 0 };
let lastTime = performance.now();

function say(text) {
  toast = { text, t: 2.4 };
}

// World-space centre of a system's star.
function sysCenter(sys) {
  return [sys.originX + sys.radius, sys.originY + sys.radius];
}

function tryDock() {
  if (!ship.dockedAt) {
    say('No dock in range — fly to a mint planet.');
    return;
  }
  const planet = ship.dockedAt;
  const taken = Math.min(ship.cargoMax - ship.cargo, planet.yield);
  if (taken <= 0) {
    say(ship.cargo >= ship.cargoMax ? 'Cargo full.' : 'That planet is tapped out.');
    return;
  }
  planet.yield -= taken;
  ship.cargo += taken;
  score += taken * 10;
  say(`Docked: +${taken} ${planet.resource} · ${ship.cargo}/${ship.cargoMax} aboard`);
}

function mine(dt) {
  // Mine the nearest resource planet while holding Space; dock when touching.
  let near = null;
  let nearD = Infinity;
  for (const sys of galaxy.systems) {
    const [cx, cy] = sysCenter(sys);
    for (const p of sys.planets) {
      if (!p.resource || p.yield <= 0) continue;
      const px = cx + Math.cos(p.angle) * p.orbit;
      const py = cy + Math.sin(p.angle) * p.orbit;
      const d = Math.hypot(px - ship.x, py - ship.y);
      if (d < p.size + 90 && d < nearD) {
        nearD = d;
        near = p;
      }
    }
  }
  ship.dockedAt = near && nearD < near.size + 34 ? near : null;

  if (near && keys.has(' ')) {
    if (miningTarget !== near) {
      miningTarget = near;
      miningProgress = 0;
    }
    miningProgress += dt * 0.6;
    if (miningProgress >= 1) {
      miningProgress = 0;
      const chunk = Math.min(4, near.yield, ship.cargoMax - ship.cargo);
      if (chunk > 0) {
        near.yield -= chunk;
        ship.cargo += chunk;
        score += chunk * 4;
        say(`Mined ${chunk} ${near.resource} · ${ship.cargo}/${ship.cargoMax}`);
      } else {
        say('Cargo full — dock with E.');
      }
    }
  } else {
    miningTarget = null;
    miningProgress = 0;
  }
}

function collideAsteroids() {
  // Asteroids bounce the ship and cost hull on a fast hit. Only rocks that
  // can actually touch the ship are tested: a bounding-box reject first,
  // then the real circle test. Without this the loop is O(all rocks in the
  // galaxy) every frame (all systems = 60-260 rocks) and drops frames.
  const R = ship.radius;
  for (const sys of galaxy.systems) {
    const [cx, cy] = sysCenter(sys);
    // Cheap reject at the system level.
    if (Math.abs(cx - ship.x) > sys.radius * 1.4 || Math.abs(cy - ship.y) > sys.radius * 1.4) {
      continue;
    }
    for (const field of sys.fields) {
      // Cheap reject at the belt level: the whole belt lives on one radius.
      const beltReach = field.orbit + sys.radius * 0.05;
      if (
        Math.abs(cx - ship.x) > beltReach + R + 8 ||
        Math.abs(cy - ship.y) > beltReach + R + 8
      ) {
        continue;
      }
      for (const rock of field.rocks) {
        const rx = cx + Math.cos(rock.angle) * rock.orbit;
        const ry = cy + Math.sin(rock.angle) * rock.orbit;
        const dx = ship.x - rx;
        const dy = ship.y - ry;
        const minDist = R + rock.size;
        // Square-distance reject before the sqrt — the common case is a miss.
        if (dx * dx + dy * dy >= minDist * minDist) continue;
        const dist = Math.hypot(dx, dy) || 0.001;
        const nx = dx / dist;
        const ny = dy / dist;
        const speed = Math.hypot(ship.vx, ship.vy);
        ship.x = rx + nx * minDist;
        ship.y = ry + ny * minDist;
        ship.vx = -nx * speed * 0.6;
        ship.vy = -ny * speed * 0.6;
        if (speed > 3.5) {
          ship.hull -= 1;
          say(`Hull hit! ${Math.max(0, ship.hull)} left`);
          if (ship.hull <= 0) resetRun();
        }
        return;
      }
    }
  }
}

function resetRun() {
  ship.hull = 3;
  ship.cargo = 0;
  ship.vx = 0;
  ship.vy = 0;
  ship.x = galaxy.systems[0].originX + galaxy.systems[0].radius;
  ship.y = galaxy.systems[0].originY + galaxy.systems[0].radius;
  score = 0;
  say('Hull breached — flight reset.');
}

function update(dt) {
  const turn = 3.2 * dt;
  if (keys.has('a') || keys.has('arrowleft')) ship.angle -= turn;
  if (keys.has('d') || keys.has('arrowright')) ship.angle += turn;

  const thrusting = keys.has('w') || keys.has('arrowup');
  const braking = keys.has('s') || keys.has('arrowdown');
  if (thrusting) {
    ship.vx += Math.cos(ship.angle) * ship.thrust;
    ship.vy += Math.sin(ship.angle) * ship.thrust;
  }
  if (braking) {
    ship.vx *= 0.94;
    ship.vy *= 0.94;
  }

  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > ship.maxSpeed) {
    ship.vx = (ship.vx / speed) * ship.maxSpeed;
    ship.vy = (ship.vy / speed) * ship.maxSpeed;
  }

  ship.x += ship.vx;
  ship.y += ship.vy;
  collideAsteroids();
  mine(dt);

  // Orbit the worlds and rocks so systems feel alive.
  for (const sys of galaxy.systems) {
    for (const p of sys.planets) p.angle += p.spin * dt * 60;
    for (const field of sys.fields) for (const r of field.rocks) r.angle += r.spin * dt * 60;
  }

  cam.x += (ship.x - cam.x) * Math.min(1, dt * 6);
  cam.y += (ship.y - cam.y) * Math.min(1, dt * 6);
  if (toast.t > 0) toast.t -= dt;
}

function drawStarfield() {
  // Fixed parallax dust so motion reads even in empty space.
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (let i = 0; i < 140; i++) {
    const sx = (i * 97.13 - cam.x * 0.25) % (w + 100);
    const sy = (i * 53.71 - cam.y * 0.25) % (h + 100);
    ctx.globalAlpha = 0.15 + ((i * 31) % 5) / 10;
    ctx.fillStyle = '#cfe4ff';
    ctx.fillRect(((sx % (w + 100)) + w + 100) % (w + 100) - 50, ((sy % (h + 100)) + h + 100) % (h + 100) - 50, 2, 2);
  }
  ctx.globalAlpha = 1;
}

function toScreen(x, y) {
  return [x - cam.x + window.innerWidth / 2, y - cam.y + window.innerHeight / 2];
}

function draw() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  ctx.fillStyle = '#04060f';
  ctx.fillRect(0, 0, w, h);
  drawStarfield();

  ctx.save();
  ctx.translate(w / 2 - cam.x, h / 2 - cam.y);

  for (const sys of galaxy.systems) {
    const [cx, cy] = sysCenter(sys);
    // Skip systems entirely off-screen.
    const margin = sys.radius * 1.4;
    if (
      cx + margin < cam.x - w / 2 ||
      cx - margin > cam.x + w / 2 ||
      cy + margin < cam.y - h / 2 ||
      cy - margin > cam.y + h / 2
    ) {
      continue;
    }

    // Faint orbit rings.
    ctx.strokeStyle = 'rgba(120,160,220,0.14)';
    ctx.lineWidth = 1;
    for (const p of sys.planets) {
      ctx.beginPath();
      ctx.arc(cx, cy, p.orbit, 0, Math.PI * 2);
      ctx.stroke();
    }

    // The star.
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, sys.radius * 0.9);
    glow.addColorStop(0, sys.star.hue);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, sys.radius * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = sys.star.hue;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();

    // Planets + resource markers.
    for (const p of sys.planets) {
      const px = cx + Math.cos(p.angle) * p.orbit;
      const py = cy + Math.sin(p.angle) * p.orbit;
      if (p.ringed) {
        ctx.strokeStyle = 'rgba(220,230,255,0.5)';
        ctx.beginPath();
        ctx.ellipse(px, py, p.size * 1.8, p.size * 0.6, 0.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = p.hue;
      ctx.beginPath();
      ctx.arc(px, py, p.size, 0, Math.PI * 2);
      ctx.fill();
      if (p.resource && p.yield > 0) {
        ctx.fillStyle = '#7dffcf';
        ctx.beginPath();
        ctx.arc(px, py - p.size - 8, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Asteroid fields.
    ctx.fillStyle = '#8a8f9c';
    for (const field of sys.fields) {
      for (const rock of field.rocks) {
        const rx = cx + Math.cos(rock.angle) * rock.orbit;
        const ry = cy + Math.sin(rock.angle) * rock.orbit;
        ctx.beginPath();
        ctx.arc(rx, ry, rock.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawShip();
  ctx.restore();
  drawHud();
}

function drawShip() {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#eaf3ff';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-12, 10);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-12, -10);
  ctx.closePath();
  ctx.fill();
  if (keys.has('w') || keys.has('arrowup')) {
    ctx.fillStyle = '#ffb055';
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(-22 - Math.random() * 8, 0);
    ctx.lineTo(-10, 5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Mining beam toward the active planet.
  if (miningTarget) {
    const [sx, sy] = toScreen(ship.x, ship.y);
    const sys = galaxy.systems.find((s) => s.planets.includes(miningTarget));
    if (sys) {
      const [cx, cy] = sysCenter(sys);
      const px = cx + Math.cos(miningTarget.angle) * miningTarget.orbit;
      const py = cy + Math.sin(miningTarget.angle) * miningTarget.orbit;
      const [tsx, tsy] = toScreen(px, py);
      ctx.strokeStyle = 'rgba(125,255,207,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tsx, tsy);
      ctx.stroke();
    }
  }
}

function drawHud() {
  const here = systemAt(galaxy, ship.x, ship.y);
  ctx.font = '14px ui-monospace, Menlo, monospace';
  ctx.fillStyle = '#dff0ff';
  ctx.fillText(`System: ${here.name}  (${here.star.kind})`, 16, 26);
  ctx.fillText(`Score ${score}`, 16, 46);
  ctx.fillText(`Cargo ${ship.cargo}/${ship.cargoMax}`, 16, 66);
  ctx.fillText(`Hull ${Math.max(0, ship.hull)}`, 16, 86);

  ctx.fillStyle = 'rgba(223,240,255,0.65)';
  ctx.fillText('W/↑ thrust · S/↓ brake · A/D turn · Space mine · E dock', 16, 112);

  if (ship.dockedAt) {
    ctx.fillStyle = '#7dffcf';
    ctx.fillText(`Docked with ${ship.dockedAt.name} — press E to bank cargo`, 16, 132);
  }
  if (miningTarget) {
    ctx.fillStyle = '#3b4a5a';
    ctx.fillRect(16, 146, 160, 8);
    ctx.fillStyle = '#7dffcf';
    ctx.fillRect(16, 146, 160 * miningProgress, 8);
  }
  if (toast.t > 0) {
    ctx.globalAlpha = Math.min(1, toast.t);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(toast.text, 16, window.innerHeight - 24);
    ctx.globalAlpha = 1;
  }
}

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
