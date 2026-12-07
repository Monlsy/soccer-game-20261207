// Boot and the one loop: input is read every frame, the match advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between title, kickoff, play, goal and
// full-time screens, with pause on top of play.
//
// ?shot=title|play|goal|fulltime stages that scene instead of running the loop:
// the play scene runs the real match forward with a simple autopilot, the goal
// and full-time scenes stage the real end states, and each paints twice and
// sets window.__shotReady, so screenshots are repeatable.
//
// window.__harbor is a debug handle for play-testing: the live state, a plain
// snapshot of it, and a few helpers (start, teleport the ball carrier, set the
// clock). It changes nothing about how the game plays.

import { STEP_SECONDS } from './config.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, ACTION_SHOOT, createInput } from './input.js';
import { createAudio } from './audio.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_KICKOFF, PHASE_PLAY, PHASE_TITLE, createMatch, stageFulltime, stageGoal, startMatch, stepMatch } from './match.js';
import { createRenderer } from './render.js';
import { GOAL_CENTRE_Y, PITCH } from './config.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const state = createMatch();
const audio = createAudio();
const renderer = createRenderer(canvas);
const input = createInput(canvas, (x, y) => renderer.toPitch(x, y));
// A start requested from outside the frame loop (window.__harbor.start).
let pendingStart = false;

function announce(message) {
  status.textContent = message;
}

/** A plain snapshot of the live match, for tests and the status line. */
function snapshot() {
  return {
    phase: state.phase,
    paused: state.paused,
    timeLeft: Math.round(state.timeLeft * 100) / 100,
    score: { ...state.score },
    shots: { ...state.shots },
    ball: { x: Math.round(state.ball.x), y: Math.round(state.ball.y), z: Math.round(state.ball.z), owner: state.ball.owner === null ? null : `${state.ball.owner.team}-${state.ball.owner.num}` },
    controlled: { num: state.controlled.num, x: Math.round(state.controlled.x), y: Math.round(state.controlled.y), stamina: Math.round(state.controlled.stamina * 100) / 100 },
    muted: audio.isMuted(),
  };
}

window.__harbor = {
  state,
  snapshot,
  start() {
    // Queued, not applied at once: the frame loop owns the screen, so a start
    // requested from outside (tests, rematch) goes through the same path as
    // the keys and the screen always follows the match.
    pendingStart = true;
  },
  /** Move the ball carrier (or the loose ball) to a spot, for play-testing. */
  teleport(x, y) {
    if (state.ball.owner !== null) {
      state.ball.owner.x = x;
      state.ball.owner.y = y;
      state.ball.owner.vx = 0;
      state.ball.owner.vy = 0;
    } else {
      state.ball.x = x;
      state.ball.y = y;
      state.ball.vx = 0;
      state.ball.vy = 0;
    }
  },
  /** Set the clock, in seconds, for play-testing the end of a match. */
  setClock(seconds) {
    state.timeLeft = seconds;
  },
};

/** The autopilot for the ?shot=play scene: chase the ball, then run at goal. */
function autopilotSteer() {
  const ball = state.ball;
  const controlled = state.controlled;
  let tx;
  let ty;
  if (ball.owner === controlled) {
    tx = PITCH.x + PITCH.width - 80;
    ty = GOAL_CENTRE_Y;
  } else if (ball.owner !== null && ball.owner.team === 'home') {
    tx = ball.x + 120;
    ty = ball.y;
  } else {
    tx = ball.x;
    ty = ball.y;
  }
  const dx = tx - controlled.x;
  const dy = ty - controlled.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function runShot(name) {
  let screen = PHASE_TITLE;
  if (name === 'play') {
    startMatch(state, audio);
    // Play ~7 seconds forward: the controlled player chases the ball, carries
    // it up the pitch and shoots when close to goal.
    for (let i = 0; i < 7 / STEP_SECONDS; i += 1) {
      const steer = autopilotSteer();
      const actions = { shoot: false, pass: false, click: null };
      if (state.ball.owner === state.controlled && state.controlled.x > PITCH.x + PITCH.width - 320) {
        actions.shoot = true;
      }
      stepMatch(state, steer, false, actions, audio, STEP_SECONDS);
      if (state.phase === PHASE_GOAL || state.phase === PHASE_FULLTIME) break;
    }
    screen = state.phase === PHASE_GOAL ? PHASE_GOAL : PHASE_PLAY;
  } else if (name === 'goal') {
    startMatch(state, audio);
    state.shots.home = 2;
    state.shots.away = 1;
    stageGoal(state, 'home', 1, 0);
    screen = PHASE_GOAL;
  } else if (name === 'fulltime') {
    startMatch(state, audio);
    state.shots.home = 3;
    state.shots.away = 1;
    stageFulltime(state, 1, 0);
    screen = PHASE_FULLTIME;
  }
  let painted = 0;
  function paint(now) {
    renderer.draw(state, screen, audio.isMuted(), now);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = PHASE_TITLE;
  let accumulator = 0;
  let last = performance.now();

  function handleActions() {
    const flags = input.takeActions();
    if (pendingStart) {
      pendingStart = false;
      startMatch(state, audio);
      screen = PHASE_KICKOFF;
      announce('Kick-off! Harbor City against Dockside Rovers.');
      return;
    }
    if (flags & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (screen === PHASE_TITLE) {
      if (flags & (ACTION_CONFIRM | ACTION_SHOOT)) {
        startMatch(state, audio);
        screen = PHASE_KICKOFF;
        announce('Kick-off! Harbor City against Dockside Rovers.');
      }
      return;
    }
    if (screen === PHASE_FULLTIME) {
      if (flags & ACTION_RESTART) {
        startMatch(state, audio);
        screen = PHASE_KICKOFF;
        announce('Rematch. Kick-off!');
      }
      return;
    }
    if (flags & ACTION_RESTART) {
      startMatch(state, audio);
      screen = PHASE_KICKOFF;
      announce('Match restarted. Kick-off!');
      return;
    }
    if (flags & ACTION_PAUSE) {
      if (screen === PHASE_PLAY) {
        state.paused = !state.paused;
        announce(state.paused ? 'Paused.' : 'Playing.');
      }
      return;
    }
    // In play, the one-shot actions go to the match step below.
    return flags;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const flags = handleActions();
    if (screen === PHASE_KICKOFF || screen === PHASE_PLAY || screen === PHASE_GOAL) {
      if (screen === PHASE_KICKOFF || screen === PHASE_GOAL) {
        // Kickoff and goal scenes advance even while the player watches.
        while (accumulator >= STEP_SECONDS) {
          const event = stepMatch(state, { x: 0, y: 0 }, false, { shoot: false, pass: false, click: null }, audio, STEP_SECONDS);
          accumulator -= STEP_SECONDS;
          if (event === 'kickoff') screen = PHASE_PLAY;
        }
      } else if (!state.paused) {
        const steer = input.steer();
        const sprint = input.sprinting();
        const click = input.click();
        while (accumulator >= STEP_SECONDS) {
          const actions = {
            shoot: Boolean(flags & ACTION_SHOOT),
            pass: Boolean(flags & ACTION_PASS),
            click,
          };
          const event = stepMatch(state, steer, sprint, actions, audio, STEP_SECONDS);
          accumulator -= STEP_SECONDS;
          if (event === 'fulltime') {
            screen = PHASE_FULLTIME;
            announce(`Full time. Harbor City ${state.score.home}, Dockside Rovers ${state.score.away}.`);
            break;
          }
          if (event === 'goal-home' || event === 'goal-away') {
            screen = PHASE_GOAL;
            const team = event === 'goal-home' ? 'Harbor City' : 'Dockside Rovers';
            announce(`Goal! ${team} score. ${state.score.home}–${state.score.away}.`);
          }
          // One-shot actions are consumed by the first step of the frame.
          actions.shoot = false;
          actions.pass = false;
        }
        input.clearClick();
      } else {
        accumulator = 0;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(state, screen, audio.isMuted(), now);
  }

  // Leaving the tab pauses a running game rather than letting it play unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === PHASE_PLAY && !state.paused) {
      state.paused = true;
      announce('Paused.');
    }
  });

  announce('Harbor Cup. Five-a-side soccer. Press Enter to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
