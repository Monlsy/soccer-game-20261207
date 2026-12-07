// Harbor Cup — every tuning number, colour and piece of geometry in one place.
// The game renders a fixed 1280x720 logical pitch; the renderer scales it to the
// window, so no rule in the other files depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

// The pitch, in logical pixels. Goals sit on the left and right edges.
export const PITCH = { x: 90, y: 110, width: 1100, height: 500 };
export const PITCH_CENTRE = { x: PITCH.x + PITCH.width / 2, y: PITCH.y + PITCH.height / 2 };

// Goal mouth: the opening in the end line. The net sticks out past the line.
export const GOAL = { mouth: 150, depth: 34, postRadius: 7, crossbarZ: 30, backWall: 58 };
export const GOAL_CENTRE_Y = PITCH.y + PITCH.height / 2;

// The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate.
export const STEP_SECONDS = 1 / 60;

// A full match lasts two minutes of play.
export const MATCH_SECONDS = 120;

// How long the kickoff countdown and the goal celebration last.
export const KICKOFF_SECONDS = 1.2;
export const GOAL_CELEBRATION_SECONDS = 3.0;

export const BALL = {
  radius: 8,
  // Ground friction: velocity kept per second while rolling.
  rollKeep: 0.55,
  // Extra drag while the ball is in the air.
  airKeep: 0.94,
  // Gravity on the ball's height, in pixels per second squared.
  gravity: 900,
  // A shot leaves the foot this fast (plus a little for a sprinting strike).
  shotSpeed: 640,
  shotSpeedSprintBonus: 90,
  // Shots rise a little and drop back down before the line; a pass stays flat.
  shotLift: 150,
  passSpeed: 430,
  // The ball is "loose" (anyone can take it) once it is rolling slower than this.
  looseSpeed: 60,
  // How close a player must be to trap a loose ball.
  trapRadius: 24,
  // How far ahead of a sprinting player the ball is dribbled.
  dribbleAhead: 16,
};

export const PLAYER = {
  radius: 14,
  // Top speed walking the ball around; sprinting is faster but drains stamina.
  speed: 240,
  sprintSpeed: 335,
  // Acceleration, in pixels per second squared.
  accel: 1500,
  // Stamina: 1 is full. Sprinting drains, resting refills.
  staminaDrain: 0.34,
  staminaRegen: 0.22,
  // A player below this stamina cannot sprint.
  sprintFloor: 0.12,
  // After a tackle or a kick, this long before the same player can kick again.
  kickCooldown: 0.35,
  // How close an opponent must be to the carrier to win the ball.
  tackleRadius: 26,
  // The keeper dives this fast when the ball is close to goal.
  keeperRushSpeed: 300,
  keeperRushRange: 260,
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Harbor City',
    short: 'HAR',
    colour: '#2f7de1',
    trim: '#bcd8ff',
    // Home attacks the right-hand goal.
    attackDir: 1,
    goalX: PITCH.x,
    ownGoalX: PITCH.x,
  },
  away: {
    key: 'away',
    name: 'Dockside Rovers',
    short: 'DOC',
    colour: '#e14b3a',
    trim: '#ffc4bc',
    // Away attacks the left-hand goal.
    attackDir: -1,
    goalX: PITCH.x + PITCH.width,
    ownGoalX: PITCH.x + PITCH.width,
  },
};

// Five-a-side formations. `home` is the spot a player stands at for kickoff,
// as a fraction of the pitch (0..1 across, 0..1 down), measured from the team's
// own goal line. The keeper is always index 0.
export const FORMATIONS = {
  home: [
    { role: 'GK', num: 1, fx: 0.04, fy: 0.5 },
    { role: 'DF', num: 4, fx: 0.24, fy: 0.28 },
    { role: 'DF', num: 5, fx: 0.24, fy: 0.72 },
    { role: 'MF', num: 8, fx: 0.48, fy: 0.38 },
    { role: 'FW', num: 9, fx: 0.48, fy: 0.62 },
  ],
  away: [
    { role: 'GK', num: 1, fx: 0.04, fy: 0.5 },
    { role: 'DF', num: 2, fx: 0.24, fy: 0.28 },
    { role: 'DF', num: 3, fx: 0.24, fy: 0.72 },
    { role: 'MF', num: 6, fx: 0.48, fy: 0.38 },
    { role: 'FW', num: 11, fx: 0.48, fy: 0.62 },
  ],
};

export const CROWD = {
  // Dots in the stands, drawn once and reused.
  count: 340,
  // How high a fan jumps when the crowd is excited (goal celebration).
  jumpHeight: 16,
};

export const PALETTE = {
  backdrop: '#0d1b2e',
  stand: '#12263f',
  standEdge: '#1d3a5c',
  grassA: '#3d9e4d',
  grassB: '#379146',
  line: 'rgba(255,255,255,0.85)',
  net: 'rgba(255,255,255,0.55)',
  post: '#f5f5f5',
  ball: '#ffffff',
  ballShade: '#1c2733',
  gold: '#ffc93c',
  text: '#f2f6fb',
  muted: '#a9bdd4',
  panel: 'rgba(10, 24, 40, 0.88)',
  panelEdge: '#2f6db3',
  home: TEAMS.home.colour,
  away: TEAMS.away.colour,
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
