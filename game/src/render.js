// Drawing only: the match state and the current screen in, pixels out. The
// 1280x720 logical pitch is scaled to fit the window and centred. Flat shapes,
// canvas text for the HUD and the panels, and a seeded crowd that jumps when the
// game gets exciting. Nothing here changes the match.

import { CROWD, FONT, GOAL, GOAL_CENTRE_Y, PALETTE, PITCH, PITCH_CENTRE, TEAMS, VIEW } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_KICKOFF, PHASE_PLAY, PHASE_TITLE, clockText } from './match.js';
import { BALL, PLAYER } from './config.js';

/** A deterministic crowd: same seats and shirt colours every visit. */
function buildCrowd() {
  let seed = 20261207;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const fans = [];
  const colours = ['#d8d8d8', '#e8b64c', '#7fb3e8', '#e88a7f', '#9fd49a', '#c9a0e0', '#f0f0f0'];
  for (let i = 0; i < CROWD.count; i += 1) {
    const side = next();
    let x;
    let y;
    if (side < 0.42) {
      // Top stand.
      x = 40 + next() * 1200;
      y = 18 + next() * 72;
    } else if (side < 0.84) {
      // Bottom stand.
      x = 40 + next() * 1200;
      y = 628 + next() * 72;
    } else if (side < 0.92) {
      // Left stand.
      x = 8 + next() * 62;
      y = 120 + next() * 480;
    } else {
      // Right stand.
      x = 1210 + next() * 62;
      y = 120 + next() * 480;
    }
    fans.push({ x, y, colour: colours[Math.floor(next() * colours.length)], phase: next() * Math.PI * 2 });
  }
  return fans;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const crowd = buildCrowd();
  const fonts = new Map();
  let timeMs = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    view.x = (canvas.width - VIEW.width * view.scale) / 2;
    view.y = (canvas.height - VIEW.height * view.scale) / 2;
  }

  function text(value, x, y, size, colour, align, weight) {
    const key = `${size}:${weight ?? ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? 400} ${size}px ${FONT}`);
    ctx.font = fonts.get(key);
    ctx.fillStyle = colour;
    ctx.textAlign = align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function circle(x, y, r, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStands(state) {
    ctx.fillStyle = PALETTE.stand;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Advertising boards around the pitch.
    ctx.fillStyle = PALETTE.standEdge;
    ctx.fillRect(PITCH.x - 26, PITCH.y - 26, PITCH.width + 52, 14);
    ctx.fillRect(PITCH.x - 26, PITCH.y + PITCH.height + 12, PITCH.width + 52, 14);
    text('HARBOR CUP', PITCH.x + 12, PITCH.y - 14, 11, '#7fa8d0', 'left', 700);
    text('HARBOR CITY  •  DOCKSIDE ROVERS', PITCH.x + PITCH.width - 12, PITCH.y - 14, 11, '#7fa8d0', 'right', 700);
    text('MAKE.FUN  •  FIVE-A-SIDE', PITCH.x + 12, PITCH.y + PITCH.height + 24, 11, '#7fa8d0', 'left', 700);
    text('HARBOUR CUP FINAL', PITCH.x + PITCH.width - 12, PITCH.y + PITCH.height + 24, 11, '#7fa8d0', 'right', 700);

    // The crowd: dots that bob when the game excites them.
    const excite = state.crowdExcite;
    for (const fan of crowd) {
      const jump = excite > 0.05 ? Math.abs(Math.sin(timeMs / 130 + fan.phase)) * CROWD.jumpHeight * excite : 0;
      circle(fan.x, fan.y - jump, 4.5, fan.colour);
    }
  }

  function drawPitch() {
    // Mown stripes.
    for (let i = 0; i < 10; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      ctx.fillRect(PITCH.x + (i * PITCH.width) / 10, PITCH.y, PITCH.width / 10, PITCH.height);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH_CENTRE.x, PITCH.y);
    ctx.lineTo(PITCH_CENTRE.x, PITCH.y + PITCH.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH_CENTRE.x, PITCH_CENTRE.y, 62, 0, Math.PI * 2);
    ctx.stroke();
    circle(PITCH_CENTRE.x, PITCH_CENTRE.y, 4, PALETTE.line);
    // Penalty boxes and six-yard boxes, both ends.
    for (const dir of [1, -1]) {
      const x0 = dir === 1 ? PITCH.x : PITCH.x + PITCH.width;
      const sign = dir;
      ctx.strokeRect(Math.min(x0, x0 + sign * 150), PITCH.y + 110, 150, PITCH.height - 220);
      ctx.strokeRect(Math.min(x0, x0 + sign * 64), PITCH.y + 185, 64, PITCH.height - 370);
      // Penalty spot.
      circle(x0 + sign * 108, PITCH_CENTRE.y, 4, PALETTE.line);
    }
    // Corner arcs.
    for (const cx of [PITCH.x, PITCH.x + PITCH.width]) {
      for (const cy of [PITCH.y, PITCH.y + PITCH.height]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawGoal(gx) {
    const top = GOAL_CENTRE_Y - GOAL.mouth / 2;
    const bottom = GOAL_CENTRE_Y + GOAL.mouth / 2;
    const dir = gx === PITCH.x ? -1 : 1;
    // Net: a translucent box sticking out past the line, with a mesh.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(Math.min(gx, gx + dir * GOAL.depth), top, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = PALETTE.net;
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i += 1) {
      const y = top + (i * GOAL.mouth) / 5;
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx + dir * GOAL.depth, y);
      ctx.stroke();
    }
    for (let i = 1; i < 3; i += 1) {
      const x = gx + dir * (i * GOAL.depth) / 3;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = PALETTE.post;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(gx, top);
    ctx.lineTo(gx, bottom);
    ctx.stroke();
    circle(gx, top, GOAL.postRadius, PALETTE.post);
    circle(gx, bottom, GOAL.postRadius, PALETTE.post);
  }

  function drawPlayers(state) {
    for (const player of state.players) {
      const team = TEAMS[player.team];
      const isControlled = state.phase === PHASE_PLAY && player === state.controlled;
      if (isControlled) {
        // The gold ring and the stamina ring around the controlled player.
        ctx.strokeStyle = PALETTE.gold;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(player.x, player.y, PLAYER.radius + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = player.stamina > 0.25 ? '#7ee787' : '#ff9d5c';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(player.x, player.y, PLAYER.radius + 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * player.stamina);
        ctx.stroke();
      }
      // Shadow, then the shirt.
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(player.x + 3, player.y + 5, PLAYER.radius, PLAYER.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(player.x, player.y, PLAYER.radius, team.colour);
      ctx.strokeStyle = team.trim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, player.y, PLAYER.radius, 0, Math.PI * 2);
      ctx.stroke();
      // Shirt number.
      text(String(player.num), player.x, player.y + 5, 13, '#ffffff', 'center', 700);
      // A small tick showing which way the player faces.
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(player.x + player.faceX * PLAYER.radius, player.y + player.faceY * PLAYER.radius);
      ctx.lineTo(player.x + player.faceX * (PLAYER.radius + 7), player.y + player.faceY * (PLAYER.radius + 7));
      ctx.stroke();
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    // The shadow stays on the ground; the ball rises above it when it flies.
    const shadowScale = 1 - Math.min(0.5, ball.z / 240);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(ball.x + 2, ball.y + 4, BALL.radius * shadowScale, BALL.radius * 0.55 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = ball.y - ball.z * 0.55;
    circle(ball.x, by, BALL.radius, PALETTE.ball);
    ctx.strokeStyle = PALETTE.ballShade;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
    ctx.stroke();
    circle(ball.x - 2.5, by - 2.5, 2.5, PALETTE.ballShade);
    circle(ball.x + 3, by + 2, 2, PALETTE.ballShade);
  }

  function drawConfetti(state) {
    for (const piece of state.confetti) {
      ctx.save();
      ctx.translate(piece.x, piece.y);
      ctx.rotate(piece.sway);
      ctx.fillStyle = piece.colour;
      ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      ctx.restore();
    }
  }

  function drawHud(state, muted) {
    // Scoreboard: top centre, always visible once the match has started. The
    // score is on the first line, the clock and the shots tally on the second,
    // all inside the panel so nothing collides with the boards below it.
    const w = 380;
    const h = 78;
    const x = (VIEW.width - w) / 2;
    const y = 10;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    text(TEAMS.home.short, x + 16, y + 34, 22, TEAMS.home.colour, 'left', 800);
    text(String(state.score.home), x + 108, y + 36, 28, PALETTE.text, 'center', 800);
    text('–', x + w / 2, y + 36, 24, PALETTE.muted, 'center', 700);
    text(String(state.score.away), x + w - 108, y + 36, 28, PALETTE.text, 'center', 800);
    text(TEAMS.away.short, x + w - 16, y + 34, 22, TEAMS.away.colour, 'right', 800);
    text(`${clockText(state.timeLeft)}   •   Shots HAR ${state.shots.home} – ${state.shots.away} DOC`, VIEW.width / 2, y + 64, 15, PALETTE.muted, 'center', 600);
    if (muted) text('MUTED (M)', VIEW.width - 16, 34, 13, PALETTE.muted, 'right', 600);
  }

  function drawPanel(title, lines, prompt, accent) {
    const w = 640;
    const lineH = 34;
    const h = 150 + lines.length * lineH;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = accent ?? PALETTE.panelEdge;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    text(title, VIEW.width / 2, y + 72, 52, PALETTE.text, 'center', 800);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 122 + i * lineH, 21, PALETTE.muted, 'center', 500);
    }
    if (prompt !== null) text(prompt, VIEW.width / 2, y + h - 30, 20, PALETTE.gold, 'center', 700);
  }

  function drawTitle(state) {
    // A dimmed pitch behind the panel, so the game is visible from the start.
    drawPitch();
    drawGoal(PITCH.x);
    drawGoal(PITCH.x + PITCH.width);
    drawPlayers(state);
    drawBall(state);
    ctx.fillStyle = 'rgba(6, 14, 26, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    text('HARBOR CUP', VIEW.width / 2, 128, 64, PALETTE.text, 'center', 800);
    text('FIVE-A-SIDE SOCCER', VIEW.width / 2, 168, 24, PALETTE.gold, 'center', 700);
    const w = 720;
    const h = 300;
    const x = (VIEW.width - w) / 2;
    const y = 210;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    text('HARBOR CITY', VIEW.width / 2 - 190, y + 84, 30, TEAMS.home.colour, 'center', 800);
    text('vs', VIEW.width / 2, y + 84, 24, PALETTE.muted, 'center', 600);
    text('DOCKSIDE ROVERS', VIEW.width / 2 + 190, y + 84, 30, TEAMS.away.colour, 'center', 800);
    text('You are Harbor City, in blue. First to the final whistle wins.', VIEW.width / 2, y + 140, 19, PALETTE.muted, 'center', 500);
    text('WASD / arrows move  •  SHIFT sprint  •  SPACE shoot', VIEW.width / 2, y + 178, 19, PALETTE.text, 'center', 500);
    text('X or click pass  •  P pause  •  R restart  •  M mute', VIEW.width / 2, y + 210, 19, PALETTE.text, 'center', 500);
    text('Press ENTER to kick off — 2:00 on the clock', VIEW.width / 2, y + 262, 21, PALETTE.gold, 'center', 700);
  }

  function drawGoalBanner(state) {
    const team = TEAMS[state.goalTeam];
    drawConfetti(state);
    const w = 680;
    const h = 150;
    const x = (VIEW.width - w) / 2;
    const y = 96;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = team.colour;
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    text('GOAL!', VIEW.width / 2, y + 72, 58, PALETTE.gold, 'center', 800);
    text(`${team.name}  ${state.score.home} – ${state.score.away}`, VIEW.width / 2, y + 116, 26, PALETTE.text, 'center', 700);
  }

  function drawFulltime(state) {
    const homeWon = state.score.home > state.score.away;
    const drawn = state.score.home === state.score.away;
    const title = drawn ? 'DRAW!' : homeWon ? 'HARBOR CITY WIN!' : 'DOCKSIDE WIN!';
    const accent = drawn ? PALETTE.gold : homeWon ? TEAMS.home.colour : TEAMS.away.colour;
    drawPanel(
      title,
      [
        `Harbor City ${state.score.home} – ${state.score.away} Dockside Rovers`,
        `Shots  HAR ${state.shots.home}  –  ${state.shots.away} DOC`,
        'A full Harbor Cup final, played to the whistle.',
      ],
      'Press R for a rematch',
      accent,
    );
  }

  /** Paint one frame. `now` is the performance timestamp, in milliseconds. */
  function draw(state, screen, muted, now) {
    timeMs = now;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

    if (screen === PHASE_TITLE) {
      drawStands(state);
      drawTitle(state);
      return;
    }

    drawStands(state);
    drawPitch();
    drawGoal(PITCH.x);
    drawGoal(PITCH.x + PITCH.width);
    drawPlayers(state);
    drawBall(state);
    drawHud(state, muted);

    if (screen === PHASE_KICKOFF) {
      text('KICK-OFF', VIEW.width / 2, VIEW.height / 2 - 40, 44, PALETTE.text, 'center', 800);
      text(state.kickoffTeam === 'home' ? 'Harbor City to start' : 'Dockside Rovers to start', VIEW.width / 2, VIEW.height / 2 + 2, 20, PALETTE.muted, 'center', 600);
    } else if (screen === PHASE_GOAL) {
      drawGoalBanner(state);
    } else if (screen === PHASE_FULLTIME) {
      ctx.fillStyle = 'rgba(6, 14, 26, 0.45)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      drawFulltime(state);
    }

    if (state.paused && screen === PHASE_PLAY) {
      ctx.fillStyle = 'rgba(6, 14, 26, 0.6)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      drawPanel('PAUSED', ['Take a breath. The harbour waits.'], 'Press P to resume', null);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Convert window pixels on the canvas to logical pitch coordinates. */
    toPitch(clientX, clientY) {
      return {
        x: (clientX * (window.devicePixelRatio || 1) - view.x) / view.scale,
        y: (clientY * (window.devicePixelRatio || 1) - view.y) / view.scale,
      };
    },
  };
}
