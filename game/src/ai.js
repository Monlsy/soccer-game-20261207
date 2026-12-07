// The brains for the nine players the human does not control. Teammates hold a
// shifted formation — their kickoff spots pulled toward the ball — and make runs
// up the pitch when their team has the ball. Opponents hunt in pairs: the two
// nearest press the carrier while the rest mark a man or drop back. Keepers sit
// on the line between their goal and the ball, and rush out when it comes close.

import { FORMATIONS, GOAL_CENTRE_Y, PITCH, PLAYER, TEAMS } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** A player's kickoff spot, as pitch coordinates, for their team. */
export function formationSpot(player, teamKey) {
  const spot = FORMATIONS[teamKey][player.index];
  const team = TEAMS[teamKey];
  const fx = team.attackDir === 1 ? spot.fx : 1 - spot.fx;
  return {
    x: PITCH.x + fx * PITCH.width,
    y: PITCH.y + spot.fy * PITCH.height,
  };
}

/** Steer a player toward a point: sets wantX/wantY as a unit vector (or 0 when there). */
function seek(player, tx, ty, deadZone) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < (deadZone ?? 10)) {
    player.wantX = 0;
    player.wantY = 0;
    return;
  }
  player.wantX = dx / d;
  player.wantY = dy / d;
}

/** The keeper's place: on the line between the goal mouth and the ball. */
function keeperSpot(player, ball) {
  const team = TEAMS[player.team];
  const gx = team.ownGoalX + team.attackDir * -14;
  const t = clamp((ball.x - gx) / (PITCH.width * 0.7), -1, 1);
  const x = gx + team.attackDir * 10 * Math.abs(t);
  const y = clamp(GOAL_CENTRE_Y + (ball.y - GOAL_CENTRE_Y) * 0.32, GOAL_CENTRE_Y - 60, GOAL_CENTRE_Y + 60);
  return { x, y };
}

/** One step of AI for a single player. `controlled` is the human's player. */
export function stepPlayerAI(state, player, dt, controlled) {
  const ball = state.ball;
  if (controlled) return;
  player.wantSprint = false;

  // A pass is coming to this player: move to meet it.
  if (player.receiving && ball.owner === null) {
    seek(player, ball.x, ball.y, 4);
    return;
  }

  if (player.role === 'GK') {
    const spot = keeperSpot(player, ball);
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const ballDist = Math.hypot(ball.x - player.x, ball.y - player.y);
    if (ball.owner === null && ballSpeed < 150 && ballDist < 120) {
      // A slow loose ball near the box: come and claim it.
      seek(player, ball.x, ball.y, 6);
      player.wantSprint = true;
    } else if (ball.owner === null && ballSpeed >= 150) {
      // A shot is flying in: hold the line between goal and ball, do not chase it.
      seek(player, spot.x, spot.y, 6);
    } else if (ball.owner !== null && ball.owner.team !== player.team && ballDist < PLAYER.keeperRushRange) {
      // The carrier is closing in: rush out to cut the angle.
      seek(player, ball.x, ball.y, 8);
      player.wantSprint = true;
    } else {
      seek(player, spot.x, spot.y, 6);
    }
    return;
  }

  const spot = formationSpot(player, player.team);
  const hasBall = ball.owner !== null && ball.owner.team === player.team;
  const weAreCarrier = ball.owner === player;

  if (weAreCarrier) {
    // Carry it up the pitch, toward the goal we attack.
    const team = TEAMS[player.team];
    const gx = team.attackDir === 1 ? PITCH.x + PITCH.width - 60 : PITCH.x + 60;
    seek(player, gx, GOAL_CENTRE_Y + (player.y - GOAL_CENTRE_Y) * 0.4, 12);
    player.wantSprint = Math.abs(gx - player.x) > 260;
    return;
  }

  if (player.team === 'home' && hasBall) {
    // A teammate with the ball: push up and offer a run beyond it.
    const shift = clamp((ball.x - PITCH.x) / PITCH.width, 0, 1);
    const team = TEAMS[player.team];
    const tx = spot.x + team.attackDir * shift * 260;
    const ty = clamp(spot.y + (ball.y - spot.y) * 0.35, PITCH.y + 30, PITCH.y + PITCH.height - 30);
    seek(player, tx, ty, 12);
    return;
  }

  if (player.team === 'away') {
    const carrier = ball.owner;
    if (carrier !== null && carrier.team === 'home') {
      // Press in pairs: the two nearest reds chase the carrier.
      const pressers = state.players
        .filter((p) => p.team === 'away' && p.role !== 'GK')
        .sort((a, b) => Math.hypot(a.x - carrier.x, a.y - carrier.y) - Math.hypot(b.x - carrier.x, b.y - carrier.y));
      if (pressers[0] === player || pressers[1] === player) {
        seek(player, carrier.x, carrier.y, 4);
        player.wantSprint = pressers[0] === player;
        return;
      }
      // The rest mark the nearest blue shirt.
      const homes = state.players.filter((p) => p.team === 'home' && p.role !== 'GK');
      let mark = homes[0];
      let best = Infinity;
      for (const home of homes) {
        const d = Math.hypot(home.x - player.x, home.y - player.y);
        if (d < best) {
          best = d;
          mark = home;
        }
      }
      if (mark !== undefined) {
        seek(player, mark.x + (mark.x - ball.x) * 0.15, mark.y, 10);
        return;
      }
    }
    if (ball.owner === null) {
      // A loose ball: the nearest red goes for it, the rest hold shape.
      const reds = state.players.filter((p) => p.team === 'away' && p.role !== 'GK');
      let nearest = reds[0];
      let best = Infinity;
      for (const red of reds) {
        const d = Math.hypot(red.x - ball.x, red.y - ball.y);
        if (d < best) {
          best = d;
          nearest = red;
        }
      }
      if (nearest === player) {
        seek(player, ball.x, ball.y, 4);
        return;
      }
    }
  }

  if (player.team === 'home' && !hasBall) {
    // We lost it: drop back toward our shape, shifted toward the ball.
    const shift = clamp((ball.x - PITCH.x) / PITCH.width, 0, 1);
    const team = TEAMS[player.team];
    const tx = spot.x - team.attackDir * (1 - shift) * 120;
    seek(player, tx, clamp(spot.y + (ball.y - spot.y) * 0.3, PITCH.y + 30, PITCH.y + PITCH.height - 30), 12);
    return;
  }

  // Default: stand on the shifted formation spot.
  const shift = clamp((ball.x - PITCH.x) / PITCH.width, 0, 1);
  const team = TEAMS[player.team];
  seek(player, spot.x + team.attackDir * (shift - 0.5) * 160, spot.y, 12);
}
