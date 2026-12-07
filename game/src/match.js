// The match itself: its state machine (title → kickoff → play → goal → full
// time), the clock, the score, the shots tally, and which home player the human
// controls. The human always steers the home outfield player nearest the ball;
// a gold ring marks them. Nothing here draws anything.

import { FORMATIONS, GOAL_CELEBRATION_SECONDS, GOAL_CENTRE_Y, KICKOFF_SECONDS, MATCH_SECONDS, PITCH, PITCH_CENTRE, TEAMS } from './config.js';
import { formationSpot, stepPlayerAI } from './ai.js';
import { passBall, shootBall, stepBall, stepPlayers } from './physics.js';

export const PHASE_TITLE = 'title';
export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

function makePlayer(teamKey, index) {
  const spot = FORMATIONS[teamKey][index];
  return {
    team: teamKey,
    index,
    role: spot.role,
    num: spot.num,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    faceX: TEAMS[teamKey].attackDir,
    faceY: 0,
    wantX: 0,
    wantY: 0,
    wantSprint: false,
    moving: false,
    sprinting: false,
    stamina: 1,
    kickCooldown: 0,
    receiving: false,
    aimOffset: 0,
  };
}

export function createMatch() {
  const players = [];
  for (let i = 0; i < 5; i += 1) players.push(makePlayer('home', i));
  for (let i = 0; i < 5; i += 1) players.push(makePlayer('away', i));

  const state = {
    phase: PHASE_TITLE,
    paused: false,
    timeLeft: MATCH_SECONDS,
    score: { home: 0, away: 0 },
    shots: { home: 0, away: 0 },
    players,
    ball: { x: PITCH_CENTRE.x, y: PITCH_CENTRE.y, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 'home' },
    controlled: players[4],
    phaseTimer: 0,
    goalScorer: null,
    goalTeam: null,
    // Who kicks off after a goal: the team that conceded.
    kickoffTeam: 'home',
    // After a kickoff nobody can be tackled for a moment, so the kickoff
    // team gets a chance to play the ball instead of losing it at once.
    tackleGrace: 0,
    crowdExcite: 0,
    confetti: [],
  };
  resetPositions(state, 'home');
  return state;
}

/** Line both teams up for kickoff; the named team takes the ball at centre. */
export function resetPositions(state, kickoffTeam) {
  for (const player of state.players) {
    const spot = formationSpot(player, player.team);
    player.x = spot.x;
    player.y = spot.y;
    player.vx = 0;
    player.vy = 0;
    player.wantX = 0;
    player.wantY = 0;
    player.stamina = 1;
    player.kickCooldown = 0;
    player.receiving = false;
    player.faceX = TEAMS[player.team].attackDir;
    player.faceY = 0;
  }
  const kicker = state.players.find((p) => p.team === kickoffTeam && p.role === 'FW');
  state.ball.x = PITCH_CENTRE.x;
  state.ball.y = PITCH_CENTRE.y;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
  state.ball.owner = kicker ?? null;
  state.ball.lastTouch = kickoffTeam;
  state.kickoffTeam = kickoffTeam;
  state.tackleGrace = 1.5;
  state.controlled = state.players.find((p) => p.team === 'home' && p.role === 'FW') ?? state.players[4];
}

/** The home outfield player nearest the ball takes the controls. */
function autoSwitch(state) {
  const ball = state.ball;
  let best = null;
  let bestDist = Infinity;
  for (const player of state.players) {
    if (player.team !== 'home' || player.role === 'GK') continue;
    const d = Math.hypot(player.x - ball.x, player.y - ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = player;
    }
  }
  if (best !== null) state.controlled = best;
}

function spawnConfetti(state) {
  state.confetti = [];
  for (let i = 0; i < 160; i += 1) {
    state.confetti.push({
      x: 240 + Math.random() * 800,
      y: -20 - Math.random() * 160,
      vy: 60 + Math.random() * 120,
      sway: Math.random() * Math.PI * 2,
      size: 5 + Math.random() * 6,
      colour: ['#ffc93c', '#2f7de1', '#e14b3a', '#ffffff', '#3d9e4d'][i % 5],
    });
  }
}

function onGoal(state, teamKey, audio) {
  state.score[teamKey] += 1;
  state.goalTeam = teamKey;
  state.goalScorer = state.ball.lastTouch === teamKey ? state.ball.owner : null;
  state.phase = PHASE_GOAL;
  state.phaseTimer = GOAL_CELEBRATION_SECONDS;
  state.crowdExcite = 1;
  spawnConfetti(state);
  if (audio !== undefined) {
    audio.horn();
  }
}

/**
 * One fixed step of the match. `steer` is the human's movement vector, `sprint`
 * whether they hold Shift, and `actions` the one-shot flags taken this frame.
 * Returns an event name ('goal-home', 'goal-away', 'fulltime', 'kickoff') or null.
 */
export function stepMatch(state, steer, sprint, actions, audio, dt) {
  if (state.phase === PHASE_TITLE) {
    // The title screen idles: the crowd murmurs, nobody plays.
    state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.2);
    return null;
  }

  if (state.phase === PHASE_KICKOFF) {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = PHASE_PLAY;
      return 'kickoff';
    }
    return null;
  }

  if (state.phase === PHASE_GOAL) {
    state.phaseTimer -= dt;
    state.crowdExcite = Math.max(0.4, state.crowdExcite - dt * 0.15);
    for (const piece of state.confetti) {
      piece.y += piece.vy * dt;
      piece.sway += dt * 3;
      piece.x += Math.sin(piece.sway) * 30 * dt;
    }
    if (state.phaseTimer <= 0) {
      const conceded = state.goalTeam === 'home' ? 'away' : 'home';
      resetPositions(state, conceded);
      state.phase = PHASE_KICKOFF;
      state.phaseTimer = KICKOFF_SECONDS;
    }
    return null;
  }

  if (state.phase === PHASE_FULLTIME) {
    state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.1);
    return null;
  }

  // PHASE_PLAY
  state.timeLeft -= dt;
  if (state.tackleGrace > 0) state.tackleGrace -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    state.phase = PHASE_FULLTIME;
    state.ball.owner = null;
    if (audio !== undefined) audio.whistle(3);
    return 'fulltime';
  }

  autoSwitch(state);
  const controlled = state.controlled;
  controlled.wantX = steer.x;
  controlled.wantY = steer.y;
  controlled.wantSprint = sprint;
  // Aim a shot slightly up or down the goal with the steering keys.
  controlled.aimOffset = steer.y * 55;

  for (const player of state.players) {
    if (player !== controlled) stepPlayerAI(state, player, dt, false);
  }

  // The human's one-shot actions, only while they have the ball.
  if (state.ball.owner === controlled) {
    if (actions.shoot) shootBall(state, controlled, audio);
    else if (actions.pass) passBall(state, controlled, actions.click, audio);
  }

  const result = stepBall(state, dt, {
    onPost: () => {
      if (audio !== undefined) audio.post();
    },
    onSave: () => {
      if (audio !== undefined) audio.gasp();
    },
  });
  stepPlayers(state, dt);

  if (result === 'home-goal') {
    onGoal(state, 'home', audio);
    return 'goal-home';
  }
  if (result === 'away-goal') {
    onGoal(state, 'away', audio);
    return 'goal-away';
  }

  // The crowd settles between moments of excitement.
  state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.25);
  return null;
}

/** Start a fresh match from the title screen. */
export function startMatch(state, audio) {
  state.score = { home: 0, away: 0 };
  state.shots = { home: 0, away: 0 };
  state.timeLeft = MATCH_SECONDS;
  state.goalTeam = null;
  state.goalScorer = null;
  state.confetti = [];
  state.crowdExcite = 0;
  resetPositions(state, 'home');
  state.phase = PHASE_KICKOFF;
  state.phaseTimer = KICKOFF_SECONDS;
  if (audio !== undefined) {
    audio.unlock();
    audio.click();
    audio.whistle(1);
  }
}

/** Format the clock as M:SS. */
export function clockText(timeLeft) {
  const total = Math.max(0, Math.ceil(timeLeft));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Stage a goal celebration for a screenshot: the named team leads by the given
 * score, the ball rests in the net they attacked, confetti falls. Uses the same
 * state the real goal path sets.
 */
export function stageGoal(state, teamKey, homeScore, awayScore) {
  state.score = { home: homeScore, away: awayScore };
  state.goalTeam = teamKey;
  state.phase = PHASE_GOAL;
  state.phaseTimer = GOAL_CELEBRATION_SECONDS;
  state.crowdExcite = 1;
  const goalX = teamKey === 'home' ? PITCH.x + PITCH.width : PITCH.x;
  state.ball.owner = null;
  state.ball.x = goalX + (teamKey === 'home' ? 14 : -14);
  state.ball.y = GOAL_CENTRE_Y;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
  spawnConfetti(state);
}

/** Stage the full-time panel for a screenshot, with the given final score. */
export function stageFulltime(state, homeScore, awayScore) {
  state.score = { home: homeScore, away: awayScore };
  state.timeLeft = 0;
  state.phase = PHASE_FULLTIME;
  state.ball.owner = null;
  state.ball.x = PITCH_CENTRE.x;
  state.ball.y = PITCH_CENTRE.y;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
}
