// The ball and the players' bodies: rolling and flying, friction, the posts,
// the net, tackles and trapping. No drawing and no screens here — stepBall and
// stepPlayers advance the match state one fixed step, and the goal checks say
// when the ball has crossed a line inside the mouth and under the bar.

import { BALL, GOAL, GOAL_CENTRE_Y, PITCH, PLAYER, TEAMS } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Which goal line the ball is nearest to crossing, and whether it is inside the mouth. */
function goalLineCrossing(ball) {
  const inMouth = Math.abs(ball.y - GOAL_CENTRE_Y) < GOAL.mouth / 2;
  if (ball.x - BALL.radius > PITCH.x + PITCH.width) return { side: 'right', inMouth };
  if (ball.x + BALL.radius < PITCH.x) return { side: 'left', inMouth };
  return null;
}

/**
 * Move the ball one step: friction on the ground, drag in the air, gravity on
 * its height, then the walls. `hooks` reports the woodwork and a keeper save.
 * Returns 'home-goal', 'away-goal', 'post' or null. The ball bounces off the
 * touchlines and the end lines outside the mouth; a ball that crosses inside
 * the mouth and under the bar is a goal, one over the bar bounces off the back
 * of the goal instead.
 */
export function stepBall(state, dt, hooks) {
  const ball = state.ball;
  if (ball.owner !== null) return null;

  // `keep` is the velocity kept per second: friction is exponential in time.
  const keep = ball.z > 1 ? BALL.airKeep : BALL.rollKeep;
  const damp = Math.pow(keep, dt);
  ball.vx *= damp;
  ball.vy *= damp;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= BALL.gravity * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }

  // A keeper's body stops a fast, low ball flying at their goal: it is parried
  // away and pops up, instead of passing straight through them.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 200 && ball.z < 20) {
    for (const keeper of state.players) {
      if (keeper.role !== 'GK') continue;
      const towardGoal = keeper.team === 'home' ? ball.vx < 0 : ball.vx > 0;
      if (!towardGoal) continue;
      const d = dist(ball.x, ball.y, keeper.x, keeper.y);
      const min = PLAYER.radius + BALL.radius;
      if (d < min && d > 0.001) {
        const nx = (ball.x - keeper.x) / d;
        const ny = (ball.y - keeper.y) / d;
        const dot = ball.vx * nx + ball.vy * ny;
        ball.vx = (ball.vx - 2 * dot * nx) * 0.45;
        ball.vy = (ball.vy - 2 * dot * ny) * 0.45;
        ball.vz = 150;
        ball.x = keeper.x + nx * min;
        ball.y = keeper.y + ny * min;
        if (hooks !== undefined && hooks.onSave !== undefined) hooks.onSave();
        break;
      }
    }
  }

  const crossing = goalLineCrossing(ball);
  if (crossing !== null && crossing.inMouth) {
    const beyond = crossing.side === 'right'
      ? ball.x > PITCH.x + PITCH.width + GOAL.backWall
      : ball.x < PITCH.x - GOAL.backWall;
    if (ball.z < GOAL.crossbarZ) {
      // Under the bar and through the mouth: a goal.
      return crossing.side === 'right' ? 'home-goal' : 'away-goal';
    }
    if (beyond) {
      // Over the bar: it hits the back of the goal and drops.
      ball.vx = -ball.vx * 0.3;
      ball.x = crossing.side === 'right'
        ? PITCH.x + PITCH.width + GOAL.backWall - BALL.radius
        : PITCH.x - GOAL.backWall + BALL.radius;
      return null;
    }
    return null;
  }

  // The posts: two circles at the ends of each mouth. A hit bounces the ball
  // off and reports it, so the game can play the woodwork sound.
  let hitPost = false;
  for (const gx of [PITCH.x, PITCH.x + PITCH.width]) {
    for (const gy of [GOAL_CENTRE_Y - GOAL.mouth / 2, GOAL_CENTRE_Y + GOAL.mouth / 2]) {
      const d = dist(ball.x, ball.y, gx, gy);
      const min = BALL.radius + GOAL.postRadius;
      if (ball.z < GOAL.crossbarZ && d < min && d > 0.001) {
        const nx = (ball.x - gx) / d;
        const ny = (ball.y - gy) / d;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
        }
        ball.x = gx + nx * min;
        ball.y = gy + ny * min;
        hitPost = true;
      }
    }
  }
  if (hitPost && hooks !== undefined && hooks.onPost !== undefined) hooks.onPost();

  // Touchlines and end lines: the ball stays in play and bounces back — except
  // inside the goal mouth, where it must be free to cross the line and score.
  const inMouthNow = Math.abs(ball.y - GOAL_CENTRE_Y) < GOAL.mouth / 2;
  if (ball.y < PITCH.y + BALL.radius) {
    ball.y = PITCH.y + BALL.radius;
    ball.vy = Math.abs(ball.vy) * 0.6;
  } else if (ball.y > PITCH.y + PITCH.height - BALL.radius) {
    ball.y = PITCH.y + PITCH.height - BALL.radius;
    ball.vy = -Math.abs(ball.vy) * 0.6;
  }
  if (!inMouthNow) {
    if (ball.x < PITCH.x + BALL.radius) {
      ball.x = PITCH.x + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.6;
    } else if (ball.x > PITCH.x + PITCH.width - BALL.radius) {
      ball.x = PITCH.x + PITCH.width - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.6;
    }
  }
  return null;
}

/** Put the ball at a player's feet while they dribble it. */
export function carryBall(player, ball) {
  const ahead = player.moving ? BALL.dribbleAhead : 6;
  ball.x = player.x + player.faceX * ahead;
  ball.y = player.y + player.faceY * ahead;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
}

/**
 * A kick. `power` is 0..1 (a pass is a soft kick, a shot is a full one);
 * `lift` raises the ball off the ground. The ball leaves the owner's feet and
 * becomes loose. Returns true when the kick happened.
 */
export function kickBall(state, player, dirX, dirY, speed, lift) {
  if (player.kickCooldown > 0) return false;
  const ball = state.ball;
  if (ball.owner !== player) return false;
  const len = Math.hypot(dirX, dirY) || 1;
  ball.owner = null;
  ball.vx = (dirX / len) * speed;
  ball.vy = (dirY / len) * speed;
  ball.vz = lift;
  ball.z = 0;
  ball.lastTouch = player.team;
  player.kickCooldown = PLAYER.kickCooldown;
  return true;
}

/** The controlled player's shot: at the goal they attack, with a little aim up or down. */
export function shootBall(state, player, audio) {
  const team = TEAMS[player.team];
  const goalX = team.attackDir === 1 ? PITCH.x + PITCH.width : PITCH.x;
  const aimY = GOAL_CENTRE_Y + (player.aimOffset || 0);
  const speed = BALL.shotSpeed + (player.sprinting ? BALL.shotSpeedSprintBonus : 0);
  const kicked = kickBall(state, player, goalX - player.x, aimY - player.y, speed, BALL.shotLift);
  if (kicked) {
    state.shots[player.team] += 1;
    if (audio !== undefined) audio.kick(true);
  }
  return kicked;
}

/**
 * Pass to a teammate: the receiver is the teammate nearest the click point, or
 * the one most in the direction the player is steering when there was no click.
 */
export function passBall(state, player, target, audio) {
  const mates = state.players.filter((p) => p.team === player.team && p !== player);
  if (mates.length === 0) return false;
  let best = mates[0];
  let bestScore = Infinity;
  for (const mate of mates) {
    let score;
    if (target !== null) {
      score = dist(mate.x, mate.y, target.x, target.y);
    } else {
      const dx = mate.x - player.x;
      const dy = mate.y - player.y;
      const along = dx * player.faceX + dy * player.faceY;
      score = Math.hypot(dx, dy) - along * 0.6;
    }
    if (score < bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  const kicked = kickBall(state, player, best.x - player.x, best.y - player.y, BALL.passSpeed, 0);
  if (kicked) {
    best.receiving = true;
    if (audio !== undefined) audio.kick(false);
  }
  return kicked;
}

/**
 * Move every player one step toward their target velocity, keep them on the
 * pitch, and resolve the ball: trapping a loose ball, and tackles — an
 * opponent close to the carrier who is not on cooldown wins it.
 */
export function stepPlayers(state, dt) {
  const ball = state.ball;
  for (const player of state.players) {
    if (player.kickCooldown > 0) player.kickCooldown -= dt;
    const speed = player.wantSprint && player.stamina > PLAYER.sprintFloor
      ? PLAYER.sprintSpeed
      : PLAYER.speed;
    const wantX = player.wantX * speed;
    const wantY = player.wantY * speed;
    player.vx += clamp(wantX - player.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
    player.vy += clamp(wantY - player.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
    player.x = clamp(player.x + player.vx * dt, PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
    player.y = clamp(player.y + player.vy * dt, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
    player.moving = Math.hypot(player.vx, player.vy) > 30;
    if (player.moving) {
      const len = Math.hypot(player.vx, player.vy);
      player.faceX = player.vx / len;
      player.faceY = player.vy / len;
    }
    player.sprinting = player.wantSprint && player.moving && player.stamina > 0;
    if (player.sprinting) {
      player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    } else {
      player.stamina = Math.min(1, player.stamina + PLAYER.staminaRegen * dt);
    }
  }

  // The carrier dribbles; everyone else may trap a loose ball or tackle.
  // No tackles during the grace after a kickoff.
  if (ball.owner !== null) {
    carryBall(ball.owner, ball);
    if (state.tackleGrace <= 0) {
      for (const player of state.players) {
        if (player.team === ball.owner.team || player.kickCooldown > 0) continue;
        if (dist(player.x, player.y, ball.x, ball.y) < PLAYER.tackleRadius) {
          ball.owner = player;
          ball.lastTouch = player.team;
          player.kickCooldown = PLAYER.kickCooldown;
          for (const p of state.players) p.receiving = false;
          break;
        }
      }
    }
    return;
  }

  if (ball.z > 4) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  // A fast ball can only be trapped by the player it was passed to; a slow
  // ball is anyone's. The receiver gets a slightly wider trap radius.
  let best = null;
  let bestDist = Infinity;
  for (const player of state.players) {
    if (speed > BALL.looseSpeed * 2.5 && !player.receiving) continue;
    const radius = player.receiving ? BALL.trapRadius * 1.6 : BALL.trapRadius;
    const d = dist(player.x, player.y, ball.x, ball.y);
    if (d < radius && d < bestDist) {
      bestDist = d;
      best = player;
    }
  }
  if (best !== null) {
    ball.owner = best;
    ball.lastTouch = best.team;
    for (const p of state.players) p.receiving = false;
    carryBall(best, ball);
  }
}
