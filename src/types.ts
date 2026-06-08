export interface Point {
  x: number;
  y: number;
}

export interface Velocity {
  vx: number;
  vy: number;
}

export enum GameState {
  MENU = 'MENU',
  PLAYING = 'PLAYING',
  TUTORIAL = 'TUTORIAL',
  GAME_OVER = 'GAME_OVER',
  VICTORY = 'VICTORY'
}

export interface Enemy {
  id: string;
  x: number;
  y: number;
  color: string;
  maxHealth: number;
  health: number;
  shootCooldown: number;
  shootInterval: number; // in frames or ms
  isAlerted: boolean;
  
  // Limbs/Arms physics representation
  leftArm: Arm;
  rightArm: Arm;
}

export interface Arm {
  id: string; // 'left' or 'right'
  length: number;
  angle: number;
  isRipped: boolean;
  health: number;
  handX: number; // calculated world pos of the hand
  handY: number;
  tetheredToPlayer: boolean; // Is player's tentacle holding this arm?
  tension: number; // 0 to 1, before popping
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  fromPlayer: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  radius: number;
  alpha: number;
  decay: number;
  isGoo: boolean;
}

export interface LevelConfig {
  id: number;
  name: string;
  cols: number;
  rows: number;
  grid: number[][]; // 0: path, 1: wall, 2: player start, 3: enemy
}

export interface RippedArmProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  rotationSpeed: number;
  damage: number;
  bounces: number;
  side: 'left' | 'right';
  ownerColor: string;
}

export enum ControlMode {
  DIRECT = 'DIRECT',         // Drag in the direction of flight (Point & shoot)
  SLINGSHOT = 'SLINGSHOT'     // Drag backwards to shoot forwards (Slingshot)
}

