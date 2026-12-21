import type { Battle, Ship } from './sim.js';

export const WIDTH = 960;
export const HEIGHT = 540;
const COLORS = { Amber: '#e8a33d', Cobalt: '#4aa3df' } as const;

function position(ship: Ship): { x: number; y: number } {
  const index = ship.id % 5;
  return { x: ship.side === 'Amber' ? 190 : WIDTH - 190, y: 130 + index * 85 };
}

function drawShip(ctx: CanvasRenderingContext2D, ship: Ship, flash: boolean): void {
  const { x, y } = position(ship);
  const dir = ship.side === 'Amber' ? 1 : -1;
  ctx.globalAlpha = ship.hp > 0 ? 1 : 0.18;
  ctx.fillStyle = flash ? '#ffffff' : COLORS[ship.side];
  ctx.beginPath();
  ctx.moveTo(x + dir * 34, y);
  ctx.lineTo(x - dir * 24, y - 22);
  ctx.lineTo(x - dir * 24, y + 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2c3a55';
  ctx.fillRect(x - 30, y + 30, 60, 6);
  ctx.fillStyle = ship.hp > 35 ? '#6fcf7a' : '#e0584f';
  ctx.fillRect(x - 30, y + 30, 60 * (ship.hp / ship.maxHp), 6);
  ctx.globalAlpha = 1;
}

/** `progress` is 0..1 through the current turn and drives the beam animation. */
export function draw(ctx: CanvasRenderingContext2D, battle: Battle | null, progress: number): void {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#141c2c';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.font = '20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.Amber;
  ctx.fillText('Amber', 24, 36);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.Cobalt;
  ctx.fillText('Cobalt', WIDTH - 24, 36);
  if (!battle) return;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#dfe6f2';
  ctx.fillText(`Turn ${battle.turn}`, WIDTH / 2, 36);

  const shot = battle.lastShot;
  const shooter = shot ? battle.ships[shot.attacker] : undefined;
  const target = shot ? battle.ships[shot.target] : undefined;
  for (const ship of battle.ships)
    drawShip(ctx, ship, Boolean(shot?.hit && target === ship && progress < 0.4));
  if (shot && shooter && target && progress < 0.7) {
    const from = position(shooter);
    const to = position(target);
    ctx.strokeStyle = shot.hit ? '#ffffff' : '#7d8aa3';
    ctx.lineWidth = shot.hit ? 3 : 1;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(
      from.x + (to.x - from.x) * Math.min(1, progress * 2),
      from.y + (to.y - from.y) * Math.min(1, progress * 2),
    );
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = shot.hit ? '#ffffff' : '#7d8aa3';
    ctx.fillText(shot.hit ? `-${shot.damage}` : 'miss', WIDTH / 2, HEIGHT - 28);
  }
}
