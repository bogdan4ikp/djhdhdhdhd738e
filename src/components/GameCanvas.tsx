import React, { useRef, useEffect, useState } from 'react';
import { GameState, Point, Enemy, Arm, Bullet, Particle, LevelConfig, RippedArmProjectile, ControlMode } from '../types';
import { audio } from '../utils/audio';
import { ShieldAlert, RefreshCw, Volume2, VolumeX, ArrowRight, Award } from 'lucide-react';

interface GameCanvasProps {
  level: LevelConfig;
  onVictory: () => void;
  onGameOver: () => void;
  gameState: GameState;
  onNextLevel?: () => void;
  isLastLevel: boolean;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  level,
  onVictory,
  onGameOver,
  gameState,
  onNextLevel,
  isLastLevel
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Game states in refs for use in animation frame (avoids closure stale states)
  const stateRef = useRef({
    player: {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 20,
      targetRadius: 20,
      health: 100,
      maxHealth: 100,
      heldArm: null as { side: 'left' | 'right'; ownerColor: string } | null,
    },
    drag: {
      isDragging: false,
      startX: 0,
      startY: 0,
      currX: 0,
      currY: 0,
      mode: 'aim' as 'aim' | 'direct' | 'none', // aim: slingshot stretch, direct: leash drag
    },
    enemies: [] as Enemy[],
    bullets: [] as Bullet[],
    particles: [] as Particle[],
    projectiles: [] as RippedArmProjectile[],
    screenShake: 0,
    score: 0,
    enemiesKilled: 0,
    totalEnemies: 0,
    isMuted: audio.getMuted(),
  });

  const [hudData, setHudData] = useState({
    health: 100,
    enemiesLeft: 0,
    score: 0,
    hasHeldArm: false,
  });

  const [controlMode, setControlMode] = useState<ControlMode>(() => {
    const saved = localStorage.getItem('custom_control_mode_choice');
    return (saved as ControlMode) || ControlMode.DIRECT;
  });

  const CELL_SIZE = 64;
  const LEVEL_COLS = level.cols;
  const LEVEL_ROWS = level.rows;
  const WORLD_WIDTH = LEVEL_COLS * CELL_SIZE;
  const WORLD_HEIGHT = LEVEL_ROWS * CELL_SIZE;

  // Viewport/camera offset
  const cameraRef = useRef({ x: 0, y: 0 });

  // Initialize level
  useEffect(() => {
    const enemiesList: Enemy[] = [];
    let startX = CELL_SIZE * 1.5;
    let startY = CELL_SIZE * 1.5;

    for (let r = 0; r < LEVEL_ROWS; r++) {
      for (let c = 0; c < LEVEL_COLS; c++) {
        const val = level.grid[r][c];
        if (val === 2) {
          // Player start position
          startX = c * CELL_SIZE + CELL_SIZE / 2;
          startY = r * CELL_SIZE + CELL_SIZE / 2;
        } else if (val === 3) {
          // Enemy start position
          const ex = c * CELL_SIZE + CELL_SIZE / 2;
          const ey = r * CELL_SIZE + CELL_SIZE / 2;
          enemiesList.push({
            id: `enemy-${r}-${c}`,
            x: ex,
            y: ey,
            color: '#f97316', // bright orange
            maxHealth: 100,
            health: 100,
            shootCooldown: Math.random() * 60,
            shootInterval: 120, // shoots every 2 seconds at 60fps
            isAlerted: false,
            leftArm: {
              id: 'left',
              length: 32,
              angle: Math.PI * 0.75,
              isRipped: false,
              health: 30,
              handX: ex - 25,
              handY: ey + 15,
              tetheredToPlayer: false,
              tension: 0,
            },
            rightArm: {
              id: 'right',
              length: 32,
              angle: Math.PI * 0.25,
              isRipped: false,
              health: 30,
              handX: ex + 25,
              handY: ey + 15,
              tetheredToPlayer: false,
              tension: 0,
            },
          });
        }
      }
    }

    stateRef.current.player.x = startX;
    stateRef.current.player.y = startY;
    stateRef.current.player.vx = 0;
    stateRef.current.player.vy = 0;
    stateRef.current.player.health = 100;
    stateRef.current.player.heldArm = null;
    stateRef.current.enemies = enemiesList;
    stateRef.current.bullets = [];
    stateRef.current.projectiles = [];
    stateRef.current.particles = [];
    stateRef.current.score = 0;
    stateRef.current.enemiesKilled = 0;
    stateRef.current.totalEnemies = enemiesList.length;

    setHudData({
      health: 100,
      enemiesLeft: enemiesList.length,
      score: 0,
      hasHeldArm: false,
    });
  }, [level]);

  // Main canvas rendering & physics loop
  useEffect(() => {
    let animationId: number;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas dimensions
    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
      }
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Particle generator
    const spawnGooParticles = (x: number, y: number, color: string, count = 10, speedMult = 1, isGoo = true) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (Math.random() * 4 + 2) * speedMult;
        stateRef.current.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color,
          radius: Math.random() * 4 + 2,
          alpha: 1,
          decay: Math.random() * 0.02 + 0.015,
          isGoo,
        });
      }
    };

    // Helper: point collision with walls
    const checkWallCollision = (px: number, py: number, r: number) => {
      let collided = false;
      let outX = px;
      let outY = py;
      let normalX = 0;
      let normalY = 0;

      // Check grid surrounding cells
      const startCol = Math.max(0, Math.floor((px - r) / CELL_SIZE));
      const endCol = Math.min(LEVEL_COLS - 1, Math.floor((px + r) / CELL_SIZE));
      const startRow = Math.max(0, Math.floor((py - r) / CELL_SIZE));
      const endRow = Math.min(LEVEL_ROWS - 1, Math.floor((py + r) / CELL_SIZE));

      for (let row = startRow; row <= endRow; row++) {
        for (let col = startCol; col <= endCol; col++) {
          if (level.grid[row][col] === 1) {
            const wallLeft = col * CELL_SIZE;
            const wallRight = wallLeft + CELL_SIZE;
            const wallTop = row * CELL_SIZE;
            const wallBottom = wallTop + CELL_SIZE;

            // Find closest point on AABB to circle
            const closestX = Math.max(wallLeft, Math.min(px, wallRight));
            const closestY = Math.max(wallTop, Math.min(py, wallBottom));

            // Distance
            const dx = px - closestX;
            const dy = py - closestY;
            const distSq = dx * dx + dy * dy;

            if (distSq < r * r && distSq > 0.01) {
              collided = true;
              const dist = Math.sqrt(distSq);
              const overlap = r - dist;
              // Push out along normal
              const nx = dx / dist;
              const ny = dy / dist;
              outX += nx * overlap;
              outY += ny * overlap;
              normalX += nx;
              normalY += ny;
            } else if (distSq === 0) {
              // Deep overlap
              collided = true;
              outY -= 4; // simple evasion
              normalY -= 1;
            }
          }
        }
      }

      // Normalize combined normals if collided
      const mag = Math.sqrt(normalX * normalX + normalY * normalY);
      if (mag > 0.01) {
        normalX /= mag;
        normalY /= mag;
      }

      return { collided, x: outX, y: outY, nx: normalX, ny: normalY };
    };

    // Line segment vs block wall collision (Line of sight)
    const checkLineOfSight = (x1: number, y1: number, x2: number, y2: number) => {
      const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 10);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const tx = x1 + (x2 - x1) * t;
        const ty = y1 + (y2 - y1) * t;
        const col = Math.floor(tx / CELL_SIZE);
        const row = Math.floor(ty / CELL_SIZE);
        if (col >= 0 && col < LEVEL_COLS && row >= 0 && row < LEVEL_ROWS) {
          if (level.grid[row][col] === 1) return false;
        }
      }
      return true;
    };

    // Main update & draw loop
    const loop = () => {
      if (gameState !== GameState.PLAYING) {
        animationId = requestAnimationFrame(loop);
        return;
      }

      const player = stateRef.current.player;
      const drag = stateRef.current.drag;
      const enemies = stateRef.current.enemies;
      const bullets = stateRef.current.bullets;
      const particles = stateRef.current.particles;
      const projectiles = stateRef.current.projectiles;

      // --- PHYSICS & LOGIC UPATES ---

      // 1. Move Player
      player.x += player.vx;
      player.y += player.vy;

      // Friction
      player.vx *= 0.95;
      player.vy *= 0.95;

      // Stop microscopic velocities
      if (Math.abs(player.vx) < 0.05) player.vx = 0;
      if (Math.abs(player.vy) < 0.05) player.vy = 0;

      // Elastic wobble radius
      player.radius += (player.targetRadius - player.radius) * 0.1;

      // Wall collision for Player
      const collision = checkWallCollision(player.x, player.y, player.radius);
      if (collision.collided) {
        player.x = collision.x;
        player.y = collision.y;

        // Bounce physics with friction
        const dot = player.vx * collision.nx + player.vy * collision.ny;
        if (dot < 0) {
          // Reflect velocity
          player.vx = (player.vx - 2 * dot * collision.nx) * 0.55;
          player.vy = (player.vy - 2 * dot * collision.ny) * 0.55;

          // Impact effects
          const speed = Math.hypot(player.vx, player.vy);
          if (speed > 1.5) {
            audio.playHit();
            spawnGooParticles(player.x - collision.nx * player.radius, player.y - collision.ny * player.radius, '#dc2626', 4, 0.4);
            stateRef.current.screenShake = Math.max(stateRef.current.screenShake, speed * 1.5);
            player.radius = player.targetRadius * 1.4; // squish vibe
          }
        }
      }

      // 2. Process Projectiles (Thrown Ripped Arms)
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const proj = projectiles[i];
        proj.x += proj.vx;
        proj.y += proj.vy;
        proj.angle += proj.rotationSpeed;

        // Wall bounce
        const projCol = checkWallCollision(proj.x, proj.y, 14);
        if (projCol.collided) {
          proj.x = projCol.x;
          proj.y = projCol.y;
          const dot = proj.vx * projCol.nx + proj.vy * projCol.ny;
          if (dot < 0) {
            proj.vx = (proj.vx - 2 * dot * projCol.nx) * 0.7;
            proj.vy = (proj.vy - 2 * dot * projCol.ny) * 0.7;
            proj.bounces++;
            audio.playHit();
            spawnGooParticles(proj.x, proj.y, '#ef4444', 3, 0.5, false);
          }
        }

        // Hit Enemies
        let hit = false;
        for (let j = enemies.length - 1; j >= 0; j--) {
          const enemy = enemies[j];
          const dist = Math.hypot(proj.x - enemy.x, proj.y - enemy.y);
          if (dist < 26) {
            enemy.health -= proj.damage;
            enemy.isAlerted = true;
            hit = true;
            audio.playHit();
            audio.playExplosion();
            spawnGooParticles(enemy.x, enemy.y, '#f97316', 12, 1.2, false);
            spawnGooParticles(proj.x, proj.y, '#ef4444', 6, 0.8, false);
            
            // Push enemy slightly
            enemy.x += proj.vx * 0.3;
            enemy.y += proj.vy * 0.3;

            stateRef.current.screenShake = 6;
            
            // floating score effect
            stateRef.current.score += 150;
            break;
          }
        }

        // Limit range/bounces
        if (hit || proj.bounces > 4 || Math.hypot(proj.vx, proj.vy) < 0.5) {
          spawnGooParticles(proj.x, proj.y, '#ef4444', 8, 0.6, false);
          projectiles.splice(i, 1);
        }
      }

      // 3. Update Enemies, their arms, and sticky tentacles
      const maxTetherRadius = 140;

      for (let i = enemies.length - 1; i >= 0; i--) {
        const enemy = enemies[i];

        // Line of sight & alertness
        const distToPlayer = Math.hypot(player.x - enemy.x, player.y - enemy.y);
        if (distToPlayer < 350) {
          const hasLOS = checkLineOfSight(enemy.x, enemy.y, player.x, player.y);
          if (hasLOS) {
            if (!enemy.isAlerted) {
              enemy.isAlerted = true;
              // Alert visual cues
              spawnGooParticles(enemy.x, enemy.y - 12, '#ef4444', 4, 0.6, false);
            }
          }
        }

        // Enemy AI shooting
        if (enemy.isAlerted && distToPlayer < 320) {
          enemy.shootCooldown++;
          // Only shoot if they have at least one unripped arm!
          const canShoot = !enemy.leftArm.isRipped || !enemy.rightArm.isRipped;
          
          if (canShoot && enemy.shootCooldown >= enemy.shootInterval) {
            enemy.shootCooldown = 0;
            audio.playShoot();

            // Calulate aiming angle (towards player plus slight error)
            const angleToPlayer = Math.atan2(player.y - enemy.y, player.x - enemy.x);
            const bulletSpeed = 4.2;

            // Trigger flash effect
            stateRef.current.bullets.push({
              x: enemy.x + Math.cos(angleToPlayer) * 25,
              y: enemy.y + Math.sin(angleToPlayer) * 25,
              vx: Math.cos(angleToPlayer) * bulletSpeed,
              vy: Math.sin(angleToPlayer) * bulletSpeed,
              radius: 6,
              damage: 15,
              fromPlayer: false,
            });

            // Mini recoil particle effect
            spawnGooParticles(
              enemy.x + Math.cos(angleToPlayer) * 25,
              enemy.y + Math.sin(angleToPlayer) * 25,
              '#e11d48',
              3,
              0.5,
              false
            );
          }
        }

        // Arm hand coordinates recalculations
        if (!enemy.leftArm.isRipped) {
          // Swing back & forth when standing still or aiming towards player
          if (enemy.isAlerted) {
            const angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
            enemy.leftArm.angle = angle - Math.PI * 0.45;
          } else {
            enemy.leftArm.angle = Math.PI * 0.75 + Math.sin(Date.now() * 0.003) * 0.3;
          }
          
          // Tethered updates
          if (enemy.leftArm.tetheredToPlayer) {
            const distHand = Math.hypot(player.x - enemy.leftArm.handX, player.y - enemy.leftArm.handY);
            if (distHand > 30) {
              // Increase tension
              enemy.leftArm.tension = Math.min(1.0, (distHand - 30) / (maxTetherRadius - 30));
              
              // Pull enemy slightly towards player with spring force
              const pullAngle = Math.atan2(player.y - enemy.leftArm.handY, player.x - enemy.leftArm.handX);
              enemy.x += Math.cos(pullAngle) * 1.5 * enemy.leftArm.tension;
              enemy.y += Math.sin(pullAngle) * 1.5 * enemy.leftArm.tension;

              // Check if arm rips!
              // Ripped gesture! Under tension, quick slingshots or distance breaks the hand!
              if (enemy.leftArm.tension >= 0.98 || (enemy.leftArm.tension >= 0.5 && Math.hypot(player.vx, player.vy) > 8)) {
                // RIP SUCCESS!
                enemy.leftArm.isRipped = true;
                enemy.leftArm.tetheredToPlayer = false;
                enemy.health -= 45; // Huge damage to enemy
                audio.playRip();
                audio.playGainArm();
                stateRef.current.screenShake = 12;

                // Visual fluid explosion
                spawnGooParticles(enemy.leftArm.handX, enemy.leftArm.handY, '#f97316', 15, 1.4, false); // Orange component blood
                spawnGooParticles(enemy.leftArm.handX, enemy.leftArm.handY, '#dc2626', 10, 1.0, true); // Crimson gore splatter

                // Add to held arm inventory
                player.heldArm = {
                  side: 'left',
                  ownerColor: enemy.color
                };
                
                stateRef.current.score += 300;
              }
            } else {
              enemy.leftArm.tension = 0;
            }
          } else {
            // Anchor hand position based on angle
            enemy.leftArm.handX = enemy.x + Math.cos(enemy.leftArm.angle) * enemy.leftArm.length;
            enemy.leftArm.handY = enemy.y + Math.sin(enemy.leftArm.angle) * enemy.leftArm.length;

            // Auto Grab Hand trigger: player of close distance with magnetic attraction
            const distToHand = Math.hypot(player.x - enemy.leftArm.handX, player.y - enemy.leftArm.handY);
            if (distToHand < 110 && !player.heldArm) {
              // Smoothly pull player slightly towards the hand (magnetic assist)
              const attractAngle = Math.atan2(enemy.leftArm.handY - player.y, enemy.leftArm.handX - player.x);
              const force = (1 - distToHand / 110) * 0.38;
              player.vx += Math.cos(attractAngle) * force;
              player.vy += Math.sin(attractAngle) * force;
            }
            if (distToHand < 65 && !player.heldArm) {
              enemy.leftArm.tetheredToPlayer = true;
              audio.playHit();
            }
          }
        }

        if (!enemy.rightArm.isRipped) {
          if (enemy.isAlerted) {
            const angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
            enemy.rightArm.angle = angle + Math.PI * 0.45;
          } else {
            enemy.rightArm.angle = Math.PI * 0.25 - Math.sin(Date.now() * 0.003) * 0.3;
          }

          if (enemy.rightArm.tetheredToPlayer) {
            const distHand = Math.hypot(player.x - enemy.rightArm.handX, player.y - enemy.rightArm.handY);
            if (distHand > 30) {
              enemy.rightArm.tension = Math.min(1.0, (distHand - 30) / (maxTetherRadius - 30));
              
              // Spring pull
              const pullAngle = Math.atan2(player.y - enemy.rightArm.handY, player.x - enemy.rightArm.handX);
              enemy.x += Math.cos(pullAngle) * 1.5 * enemy.rightArm.tension;
              enemy.y += Math.sin(pullAngle) * 1.5 * enemy.rightArm.tension;

              if (enemy.rightArm.tension >= 0.98 || (enemy.rightArm.tension >= 0.5 && Math.hypot(player.vx, player.vy) > 8)) {
                // RIP SUCCESS!
                enemy.rightArm.isRipped = true;
                enemy.rightArm.tetheredToPlayer = false;
                enemy.health -= 45;
                audio.playRip();
                audio.playGainArm();
                stateRef.current.screenShake = 12;

                spawnGooParticles(enemy.rightArm.handX, enemy.rightArm.handY, '#f97316', 15, 1.4, false);
                spawnGooParticles(enemy.rightArm.handX, enemy.rightArm.handY, '#dc2626', 10, 1.0, true);

                player.heldArm = {
                  side: 'right',
                  ownerColor: enemy.color
                };
                
                stateRef.current.score += 300;
              }
            } else {
              enemy.rightArm.tension = 0;
            }
          } else {
            enemy.rightArm.handX = enemy.x + Math.cos(enemy.rightArm.angle) * enemy.rightArm.length;
            enemy.rightArm.handY = enemy.y + Math.sin(enemy.rightArm.angle) * enemy.rightArm.length;

            const distToHand = Math.hypot(player.x - enemy.rightArm.handX, player.y - enemy.rightArm.handY);
            if (distToHand < 110 && !player.heldArm) {
              // Smoothly pull player slightly towards the hand (magnetic assist)
              const attractAngle = Math.atan2(enemy.rightArm.handY - player.y, enemy.rightArm.handX - player.x);
              const force = (1 - distToHand / 110) * 0.38;
              player.vx += Math.cos(attractAngle) * force;
              player.vy += Math.sin(attractAngle) * force;
            }
            if (distToHand < 65 && !player.heldArm) {
              enemy.rightArm.tetheredToPlayer = true;
              audio.playHit();
            }
          }
        }

        // Enemy collision against maze walls (since we pulled them!)
        const enemyCol = checkWallCollision(enemy.x, enemy.y, 22);
        if (enemyCol.collided) {
          enemy.x = enemyCol.x;
          enemy.y = enemyCol.y;

          // If tethered and pulled with high velocity, hitting walls smashes them!
          const tethered = enemy.leftArm.tetheredToPlayer || enemy.rightArm.tetheredToPlayer;
          if (tethered && Math.hypot(player.vx, player.vy) > 4) {
            const damage = Math.round(Math.hypot(player.vx, player.vy) * 4);
            enemy.health -= damage;
            audio.playHit();
            stateRef.current.screenShake = 7;
            spawnGooParticles(enemy.x, enemy.y, '#f97316', 8, 0.8, false);
          }
        }

        // If enemy died, delete it and score big!
        if (enemy.health <= 0) {
          audio.playExplosion();
          spawnGooParticles(enemy.x, enemy.y, '#f97316', 22, 1.6, false);
          
          // Untether player if they were holding their hand
          if (enemy.leftArm.tetheredToPlayer || enemy.rightArm.tetheredToPlayer) {
            stateRef.current.screenShake = 14;
          }

          enemies.splice(i, 1);
          stateRef.current.enemiesKilled++;
          stateRef.current.score += 500;
        }
      }

      // 4. Update Bullets
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += b.vx;
        b.y += b.vy;

        // Check Wall Collision
        const bCol = checkWallCollision(b.x, b.y, b.radius);
        if (bCol.collided) {
          spawnGooParticles(b.x, b.y, '#fb7185', 3, 0.4, false);
          bullets.splice(i, 1);
          continue;
        }

        // Hit Player
        const distToPlayer = Math.hypot(b.x - player.x, b.y - player.y);
        if (distToPlayer < player.radius + b.radius) {
          player.health -= b.damage;
          audio.playHit();
          spawnGooParticles(player.x, player.y, '#dc2626', 8, 0.7, true); // crimson splats
          stateRef.current.screenShake = 45;
          bullets.splice(i, 1);

          if (player.health <= 0) {
            audio.playExplosion();
            onGameOver();
          }
          continue;
        }
      }

      // 5. Update Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.98;
        p.vy *= 0.98;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
        }
      }

      // Update local HUD React state periodically
      if (Math.random() < 0.15) {
        setHudData({
          health: Math.max(0, Math.floor(player.health)),
          enemiesLeft: enemies.length,
          score: stateRef.current.score,
          hasHeldArm: player.heldArm !== null,
        });
      }

      // Check Victory Condition
      if (enemies.length === 0 && stateRef.current.totalEnemies > 0) {
        onVictory();
      }

      // --- RENDERING SECTION ---

      // Screen shakes calculation
      let dx = 0;
      let dy = 0;
      if (stateRef.current.screenShake > 0.1) {
        dx = (Math.random() * 2 - 1) * stateRef.current.screenShake;
        dy = (Math.random() * 2 - 1) * stateRef.current.screenShake;
        stateRef.current.screenShake *= 0.88;
      }

      // Camera logic: follows player smoothly with dynamic lead/aim offsets (normal camera)
      let camOffsetX = 0;
      let camOffsetY = 0;
      if (drag.isDragging && drag.mode === 'aim') {
        const dxDrag = drag.currX - drag.startX;
        const dyDrag = drag.currY - drag.startY;
        const dragDist = Math.hypot(dxDrag, dyDrag);
        if (dragDist > 15) {
          const maxDrag = 150;
          const cappedDist = Math.min(maxDrag, dragDist);
          const angleDrag = Math.atan2(dyDrag, dxDrag);
          let aimX = Math.cos(angleDrag) * (cappedDist * 1.8);
          let aimY = Math.sin(angleDrag) * (cappedDist * 1.8);
          if (controlMode === ControlMode.SLINGSHOT) {
            aimX = -aimX;
            aimY = -aimY;
          }
          camOffsetX = aimX * 0.45;
          camOffsetY = aimY * 0.45;
        }
      } else {
        const velMag = Math.hypot(player.vx, player.vy);
        if (velMag > 0.8) {
          camOffsetX = (player.vx / velMag) * Math.min(150, velMag * 11);
          camOffsetY = (player.vy / velMag) * Math.min(150, velMag * 11);
        }
      }

      const targetCamX = player.x + camOffsetX - canvas.width / 2;
      const targetCamY = player.y + camOffsetY - canvas.height / 2;
      cameraRef.current.x += (targetCamX - cameraRef.current.x) * 0.095;
      cameraRef.current.y += (targetCamY - cameraRef.current.y) * 0.095;

      // Lock camera bounds inside world
      cameraRef.current.x = Math.max(0, Math.min(WORLD_WIDTH - canvas.width, cameraRef.current.x));
      cameraRef.current.y = Math.max(0, Math.min(WORLD_HEIGHT - canvas.height, cameraRef.current.y));

      const camX = cameraRef.current.x + dx;
      const camY = cameraRef.current.y + dy;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Save transform coordinate
      ctx.save();
      ctx.translate(-camX, -camY);

      // A. DRAW GRID BACKGROUND & SPACE
      ctx.fillStyle = '#090514'; // cosmic deep space dark theme
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

      // Neon cyber background grid lines
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.04)';
      ctx.lineWidth = 1;
      for (let x = 0; x < WORLD_WIDTH; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, WORLD_HEIGHT);
        ctx.stroke();
      }
      for (let y = 0; y < WORLD_HEIGHT; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WORLD_WIDTH, y);
        ctx.stroke();
      }

      // B. DRAW WALLS
      for (let r = 0; r < LEVEL_ROWS; r++) {
        for (let c = 0; c < LEVEL_COLS; c++) {
          if (level.grid[r][c] === 1) {
            const wx = c * CELL_SIZE;
            const wy = r * CELL_SIZE;

            // Draw solid steel laboratory brick background
            ctx.fillStyle = '#0f172a'; // Deep laboratory slate blue
            ctx.fillRect(wx, wy, CELL_SIZE, CELL_SIZE);

            // Shading plate structure
            ctx.fillStyle = '#1e293b'; // Lighter steel plate
            ctx.fillRect(wx + 3, wy + 3, CELL_SIZE - 6, CELL_SIZE - 6);

            // Metallic rivet screws on the corners of lab panels
            ctx.fillStyle = '#64748b'; // Rivet color
            const rivetOffset = 6;
            ctx.beginPath();
            ctx.arc(wx + rivetOffset, wy + rivetOffset, 2, 0, Math.PI * 2);
            ctx.arc(wx + CELL_SIZE - rivetOffset, wy + rivetOffset, 2, 0, Math.PI * 2);
            ctx.arc(wx + rivetOffset, wy + CELL_SIZE - rivetOffset, 2, 0, Math.PI * 2);
            ctx.arc(wx + CELL_SIZE - rivetOffset, wy + CELL_SIZE - rivetOffset, 2, 0, Math.PI * 2);
            ctx.fill();

            // Accent: laboratory hazard warning stripes or reactor glowing cells
            // Use cell coordinates to generate a gorgeous procedurally rich and varied map!
            const formula = (r * 11 + c * 17) % 6;
            if (formula === 0) {
              // Diagonal black/yellow caution warning stripes
              ctx.save();
              ctx.beginPath();
              ctx.rect(wx + 4, wy + 4, CELL_SIZE - 8, CELL_SIZE - 8);
              ctx.clip();
              ctx.fillStyle = '#eab308'; // Warning yellow
              ctx.fillRect(wx, wy, CELL_SIZE, CELL_SIZE);
              
              ctx.strokeStyle = '#0f172a'; // Black hazard stripes
              ctx.lineWidth = 7;
              for (let offset = -CELL_SIZE; offset < CELL_SIZE * 2; offset += 16) {
                ctx.beginPath();
                ctx.moveTo(wx + offset, wy - 5);
                ctx.lineTo(wx + offset + 20, wy + CELL_SIZE + 5);
                ctx.stroke();
              }
              ctx.restore();
            } else if (formula === 1) {
              // Neon chemical glass tubes with rising bubbling fluid
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(wx + 5, wy + 5, CELL_SIZE - 10, CELL_SIZE - 10);

              // Glass container
              ctx.fillStyle = 'rgba(16, 185, 129, 0.25)'; // toxic neon green fluid
              ctx.fillRect(wx + 16, wy + 8, CELL_SIZE - 32, CELL_SIZE - 16);

              ctx.strokeStyle = '#10b981'; // Green neon glow
              ctx.lineWidth = 2.5;
              ctx.strokeRect(wx + 16, wy + 8, CELL_SIZE - 32, CELL_SIZE - 16);

              // Floating bubble inside tube
              const bubbleY = wy + 10 + ((Date.now() / 22) % (CELL_SIZE - 24));
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(wx + CELL_SIZE / 2, bubbleY, 3, 0, Math.PI * 2);
              ctx.fill();
            } else if (formula === 2) {
              // Glowing scientific bio-monitor screen
              ctx.fillStyle = '#020617';
              ctx.fillRect(wx + 8, wy + 8, CELL_SIZE - 16, CELL_SIZE - 16);
              ctx.strokeStyle = '#38bdf8'; // Cyan monitor trim
              ctx.lineWidth = 1.5;
              ctx.strokeRect(wx + 8, wy + 8, CELL_SIZE - 16, CELL_SIZE - 16);

              // Animated biological heart wave
              ctx.strokeStyle = '#06b6d4';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              const monitorOffset = (Date.now() / 15) % 40;
              ctx.moveTo(wx + 10, wy + CELL_SIZE / 2);
              for (let px = wx + 11; px < wx + CELL_SIZE - 10; px++) {
                const wave = Math.sin((px - wx - monitorOffset) * 0.3) * 6;
                ctx.lineTo(px, wy + CELL_SIZE / 2 + wave);
              }
              ctx.stroke();
            } else {
              // Standard industrial laboratory steel plates with simple grid panel detailing
              ctx.strokeStyle = '#334155';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(wx + CELL_SIZE / 2, wy + 4);
              ctx.lineTo(wx + CELL_SIZE / 2, wy + CELL_SIZE - 4);
              ctx.moveTo(wx + 4, wy + CELL_SIZE / 2);
              ctx.lineTo(wx + CELL_SIZE - 4, wy + CELL_SIZE / 2);
              ctx.stroke();
            }

            // Outer dark neat framing border
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(wx, wy, CELL_SIZE, CELL_SIZE);
          }
        }
      }

      // C. DRAW INSTRUCTIONS inside the maze floor (immersive)
      ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
      ctx.font = '600 16px "Inter", sans-serif';
      ctx.textAlign = 'center';
      
      const startCellCol = level.grid.map(row => row.indexOf(2)).find(idx => idx !== -1) || 1;
      const startCellRow = level.grid.findIndex(row => row.includes(2)) || 1;
      
      ctx.fillText(
        '← ПОТЯНИ СЛИЗЬ И ОТПУСТИ ДЛЯ ПРЫЖКА →',
        startCellCol * CELL_SIZE + CELL_SIZE / 2,
        startCellRow * CELL_SIZE - 15
      );

      ctx.fillText(
        'ПРИБЛИЗЬСЯ К РУКАМ ВРАГА ДЛЯ ЗАХВАТА',
        startCellCol * CELL_SIZE + CELL_SIZE / 2,
        (startCellRow + 1) * CELL_SIZE + 40
      );

      // D. DRAW PARTICLES
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1.0; // Reset transparency

      // E. DRAW STICKY TENTACLES BETWEEN SLIME AND HELD ARMS (IF TETHERED OR IN RANGE)
      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i];

        // Left arm tether
        if (!enemy.leftArm.isRipped && enemy.leftArm.tetheredToPlayer) {
          drawGooLine(ctx, player.x, player.y, enemy.leftArm.handX, enemy.leftArm.handY, enemy.leftArm.tension);
        } else if (!enemy.leftArm.isRipped && !player.heldArm) {
          // Proximity searching red tendril reaching out (magnetic visual feedback)
          const dHand = Math.hypot(player.x - enemy.leftArm.handX, player.y - enemy.leftArm.handY);
          if (dHand < 110) {
            ctx.save();
            ctx.lineWidth = Math.max(1.5, 4.5 * (1 - dHand / 110));
            ctx.strokeStyle = `rgba(220, 38, 38, ${0.4 + 0.5 * (1 - dHand / 110)})`;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(player.x, player.y);
            const wave = Math.sin(Date.now() * 0.015 + i) * 12;
            const wX = (player.x + enemy.leftArm.handX) / 2 + (Math.random() - 0.5) * 2 + Math.cos(Date.now() * 0.005) * wave;
            const wY = (player.y + enemy.leftArm.handY) / 2 + (Math.random() - 0.5) * 2 + Math.sin(Date.now() * 0.005) * wave;
            ctx.quadraticCurveTo(wX, wY, enemy.leftArm.handX, enemy.leftArm.handY);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Right arm tether
        if (!enemy.rightArm.isRipped && enemy.rightArm.tetheredToPlayer) {
          drawGooLine(ctx, player.x, player.y, enemy.rightArm.handX, enemy.rightArm.handY, enemy.rightArm.tension);
        } else if (!enemy.rightArm.isRipped && !player.heldArm) {
          // Proximity searching red tendril reaching out (magnetic visual feedback)
          const dHand = Math.hypot(player.x - enemy.rightArm.handX, player.y - enemy.rightArm.handY);
          if (dHand < 110) {
            ctx.save();
            ctx.lineWidth = Math.max(1.5, 4.5 * (1 - dHand / 110));
            ctx.strokeStyle = `rgba(220, 38, 38, ${0.4 + 0.5 * (1 - dHand / 110)})`;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(player.x, player.y);
            const wave = Math.cos(Date.now() * 0.015 - i) * 12;
            const wX = (player.x + enemy.rightArm.handX) / 2 + (Math.random() - 0.5) * 2 + Math.cos(Date.now() * 0.005) * wave;
            const wY = (player.y + enemy.rightArm.handY) / 2 + (Math.random() - 0.5) * 2 + Math.sin(Date.now() * 0.005) * wave;
            ctx.quadraticCurveTo(wX, wY, enemy.rightArm.handX, enemy.rightArm.handY);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // F. DRAW ENEMIES WITH THEIR LIMBS
      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i];

        // Draw Alert Indicator
        if (enemy.isAlerted) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(enemy.x, enemy.y - 32, 4 + Math.sin(Date.now() * 0.01) * 1.5, 0, Math.PI * 2);
          ctx.fill();

          // Exclamation outline mark
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('!', enemy.x, enemy.y - 29);
        }

        // Draw Arms (if not ripped)
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';

        // Draw Left Arm
        if (!enemy.leftArm.isRipped) {
          ctx.strokeStyle = enemy.leftArm.tetheredToPlayer ? '#ef4444' : '#f97316';
          
          // Outer skeletal structure of a mechanical arm
          ctx.beginPath();
          ctx.moveTo(enemy.x - 12, enemy.y);
          // Elastic joints under tension
          const midX = (enemy.x - 12 + enemy.leftArm.handX) / 2 + (enemy.rightArm.tetheredToPlayer ? (Math.random() - 0.5) * 4 : 0);
          const midY = (enemy.y + enemy.leftArm.handY) / 2 + (enemy.rightArm.tetheredToPlayer ? (Math.random() - 0.5) * 4 : 0);
          ctx.lineTo(midX, midY);
          ctx.lineTo(enemy.leftArm.handX, enemy.leftArm.handY);
          ctx.stroke();

          // Draw hand joint
          ctx.fillStyle = enemy.leftArm.tetheredToPlayer ? '#f87171' : '#b45309';
          ctx.beginPath();
          ctx.arc(enemy.leftArm.handX, enemy.leftArm.handY, 8 + enemy.leftArm.tension * 5, 0, Math.PI * 2);
          ctx.fill();

          // Gun end nozzles or red alert core inside hand
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(enemy.leftArm.handX, enemy.leftArm.handY, 3, 0, Math.PI * 2);
          ctx.fill();
        }

        // Draw Right Arm
        if (!enemy.rightArm.isRipped) {
          ctx.strokeStyle = enemy.rightArm.tetheredToPlayer ? '#ef4444' : '#f97316';

          ctx.beginPath();
          ctx.moveTo(enemy.x + 12, enemy.y);
          const midX = (enemy.x + 12 + enemy.rightArm.handX) / 2 + (enemy.rightArm.tetheredToPlayer ? (Math.random() - 0.5) * 4 : 0);
          const midY = (enemy.y + enemy.rightArm.handY) / 2 + (enemy.rightArm.tetheredToPlayer ? (Math.random() - 0.5) * 4 : 0);
          ctx.lineTo(midX, midY);
          ctx.lineTo(enemy.rightArm.handX, enemy.rightArm.handY);
          ctx.stroke();

          ctx.fillStyle = enemy.rightArm.tetheredToPlayer ? '#f87171' : '#b45309';
          ctx.beginPath();
          ctx.arc(enemy.rightArm.handX, enemy.rightArm.handY, 8 + enemy.rightArm.tension * 5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(enemy.rightArm.handX, enemy.rightArm.handY, 3, 0, Math.PI * 2);
          ctx.fill();
        }

        // Draw Main Body of Enemy
        ctx.fillStyle = '#1e1b4b'; // Dark metal armor
        ctx.strokeStyle = enemy.color;
        ctx.lineWidth = 4;
        
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.y, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Eye core glowing of enemy
        ctx.fillStyle = enemy.isAlerted ? '#f43f5e' : '#e2e8f0';
        ctx.beginPath();
        // Eye size expands if alerted
        const eyeSize = enemy.isAlerted ? 7 : 4;
        ctx.arc(enemy.x, enemy.y - 2, eyeSize, 0, Math.PI * 2);
        ctx.fill();

        // Metal grills
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(enemy.x - 10, enemy.y + 6, 20, 4);

        // Draw Enemy lifebar
        if (enemy.health < enemy.maxHealth) {
          const barW = 40;
          const barH = 5;
          ctx.fillStyle = '#475569';
          ctx.fillRect(enemy.x - barW / 2, enemy.y - 32, barW, barH);
          ctx.fillStyle = '#f97316';
          ctx.fillRect(enemy.x - barW / 2, enemy.y - 32, barW * (enemy.health / enemy.maxHealth), barH);
        }
      }

      // G. DRAW BULLETS
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        
        // Draw glow vector tail
        const tailLength = 12;
        const speed = Math.hypot(b.vx, b.vy);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.4)';
        ctx.lineWidth = b.radius * 1.5;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - (b.vx / speed) * tailLength, b.y - (b.vy / speed) * tailLength);
        ctx.stroke();

        // Core bullet circular shell
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius / 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // H. DRAW THROWN RIPPED ARMS
      for (let i = 0; i < projectiles.length; i++) {
        const proj = projectiles[i];
        ctx.save();
        ctx.translate(proj.x, proj.y);
        ctx.rotate(proj.angle);

        // Draw mechanical arm/joint debris spinning spinning!
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(16, 0);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();

        // Squelching green blood indicator
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(-16, 0, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // I. DRAW PLAYER SLIME
      ctx.save();

      // Slime squish/stretch calculations based on current velocity
      const angle = Math.atan2(player.vy, player.vx);
      const velMag = Math.hypot(player.vx, player.vy);
      
      let stretchX = 1.0;
      let stretchY = 1.0;
      
      if (velMag > 0.1) {
        // Stretch in velocity direction, squish perpendicular to velocity
        stretchX = 1 + Math.min(0.6, velMag * 0.04);
        stretchY = 1 - Math.min(0.3, velMag * 0.03);
      } else if (drag.isDragging && drag.mode === 'aim') {
        // Stretch based on drag distance
        const dxDrag = drag.currX - drag.startX;
        const dyDrag = drag.currY - drag.startY;
        const dragDist = Math.hypot(dxDrag, dyDrag);
        const dragAngle = Math.atan2(dyDrag, dxDrag);

        ctx.translate(player.x, player.y);
        ctx.rotate(dragAngle);
        
        stretchX = 1 + Math.min(0.8, dragDist * 0.005);
        stretchY = 1 - Math.min(0.4, dragDist * 0.0035);
        ctx.scale(stretchX, stretchY);
        // Draw the local body below
      } else {
        // Subtle wobbly idle heartbeat breathing
        const pulse = Math.sin(Date.now() * 0.006) * 0.03;
        stretchX = 1 + pulse;
        stretchY = 1 - pulse;
      }

      if (!(drag.isDragging && drag.mode === 'aim')) {
        ctx.translate(player.x, player.y);
        ctx.rotate(angle);
        ctx.scale(stretchX, stretchY);
      }

      // PROCEDURAL HORROR PIXEL ART RENDERING FOR CRIMSON BIOMASS MONSTER
      const r = player.radius;
      
      // Keep glow on the horror pixel pile
      ctx.shadowColor = '#dc2626';
      ctx.shadowBlur = drag.isDragging ? 18 : 8;

      // Draw shadow outline silhouette first
      ctx.fillStyle = '#050205';
      ctx.beginPath();
      ctx.arc(0, 0, r + 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0; // reset
      
      // Iterate grid coordinate with step of 3 pixels for a crisp retro pixel-art aesthetic!
      const pixelSize = 3;
      for (let px = -r - 3; px <= r + 3; px += pixelSize) {
        for (let py = -r - 3; py <= r + 3; py += pixelSize) {
          const dist = Math.hypot(px, py);
          if (dist <= r) {
            // Determine if inside hollow eye, mouth, teeth or general gory meat texture
            let color = '';
            
            // Front Mouth Cavity (Cavernous screaming orifice from uploaded reference)
            // Mouth center is placed at px = r * 0.45, py = 0
            const mouthDx = px - r * 0.45;
            const mouthDy = py;
            const distToMouthCenter = Math.hypot(mouthDx, mouthDy);
            const insideMouth = distToMouthCenter < r * 0.55 && px > 0;
            
            if (insideMouth) {
              // Draw Cavernous black mouth with razor-sharp yellow/white fangs inside
              const isFang = Math.abs(distToMouthCenter - r * 0.52) < r * 0.08 + 1.5 && (Math.floor(py) % 5 === 0);
              if (isFang) {
                color = '#fef08a'; // Sharp yellow-ivory fangs
              } else {
                color = '#000000'; // Pure bottomless dark maw
              }
            } else {
              // Red-glowing hollow eye-sockets (2 eerie narrow eyes on the top and bottom front)
              const eyeUpperDist = Math.hypot(px - r * 0.15, py + r * 0.28);
              const eyeLowerDist = Math.hypot(px - r * 0.15, py - r * 0.28);
              
              if (eyeUpperDist < 5.5 || eyeLowerDist < 5.5) {
                // Hollow dark outline of the eye socket
                if (eyeUpperDist < 2.2 || eyeLowerDist < 2.2) {
                  color = '#ef4444'; // Glowing burning red pupil
                } else if (eyeUpperDist < 3.8 || eyeLowerDist < 3.8) {
                  color = '#f87171'; // Bloody light outline
                } else {
                  color = '#1f0005'; // Dark socket depth
                }
              } else {
                // Background meat texture: Multi-layered bloody pixel noise
                // We add sin/cos variations that create slimy folds and miniature skull hollows
                const organicPatterns = Math.sin(px * 0.2) * Math.cos(py * 0.2) 
                                      + Math.sin(px * 0.08 - py * 0.08 + Date.now() * 0.004) * 0.6;
                
                // Let's procedurally render a tiny skull inside the body for insane visual flavor!
                // Let's place a miniature skull in the back/center
                const skullDx = px + r * 0.35;
                const skullDy = py - r * 0.1;
                const distToMiniSkull = Math.hypot(skullDx, skullDy);
                
                if (distToMiniSkull < 5.5) {
                  // Small skull outline
                  if (Math.abs(skullDx) < 2 && Math.abs(skullDy) < 2) {
                    color = '#030001'; // Skull nose/eyes cavity
                  } else {
                    color = '#fecdd3'; // Skull pale flesh bone color
                  }
                } else {
                  // Standard fleshy biomechanical texture
                  if (organicPatterns < -0.7) {
                    color = '#170001'; // Ultra-deep dark shade / gore crevice
                  } else if (organicPatterns < -0.15) {
                    color = '#450608'; // Fleshy shadow
                  } else if (organicPatterns < 0.4) {
                    color = '#991b1b'; // Bloody crimson base
                  } else if (organicPatterns < 0.82) {
                    color = '#dc2626'; // Vibrant blood mass
                  } else {
                    color = '#fca5a5'; // Wet skin sheen reflection (matching pixel highlights)
                  }
                }
              }
            }
            
            // Draw the individual pixel cell!
            ctx.fillStyle = color;
            ctx.fillRect(px - 1, py - 1, pixelSize + 1, pixelSize + 1);
          }
        }
      }

      // If holding an arm, render it physically stuck inside the slime's gelatinous back!
      if (player.heldArm) {
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-player.radius * 0.8, -12);
        ctx.lineTo(-player.radius * 0.8, 12);
        ctx.stroke();

        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(-player.radius * 0.8, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // J. DRAW DRAG / AIM SLINGSHOT GUIDE LINE (if aiming)
      if (drag.isDragging && drag.mode === 'aim') {
        const dxDrag = drag.currX - drag.startX;
        const dyDrag = drag.currY - drag.startY;
        const dragDist = Math.hypot(dxDrag, dyDrag);
        
        if (dragDist > 15) {
          // Cap the drag force coordinates visually
          const maxDrag = 150;
          const cappedDist = Math.min(maxDrag, dragDist);
          const ratio = cappedDist / maxDrag;

          const angleDrag = Math.atan2(dyDrag, dxDrag);

          // Calculate target coordinates based on selected control mode
          let targetX = player.x + Math.cos(angleDrag) * (cappedDist * 1.8);
          let targetY = player.y + Math.sin(angleDrag) * (cappedDist * 1.8);

          if (controlMode === ControlMode.SLINGSHOT) {
            // Slingshot is pulled BACKWARDS, slime shoots FORWARDS!
            targetX = player.x - Math.cos(angleDrag) * (cappedDist * 1.8);
            targetY = player.y - Math.sin(angleDrag) * (cappedDist * 1.8);
          }

          // Aiming dotted path
          ctx.strokeStyle = player.heldArm ? '#f43f5e' : '#34d399';
          ctx.lineWidth = 3;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(player.x, player.y);
          ctx.lineTo(targetX, targetY);
          ctx.stroke();
          ctx.setLineDash([]); // Reset dash

          // Draw target circle at end point
          ctx.fillStyle = player.heldArm ? 'rgba(244, 63, 94, 0.4)' : 'rgba(52, 211, 153, 0.4)';
          ctx.beginPath();
          ctx.arc(targetX, targetY, player.heldArm ? 14 : 8, 0, Math.PI * 2);
          ctx.fill();

          // If holds a skeleton arm: show weapon icon rotating
          if (player.heldArm) {
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 10px monospace';
            ctx.fillText('ОРУЖИЕ ГОТОВО', player.x, player.y - player.radius - 20);
          }
        }
      }

      // Restores coordinate context
      ctx.restore();

      animationId = requestAnimationFrame(loop);
    };

    // Helper: Elastic meaty crimson string connecting elements
    const drawGooLine = (
      cContext: CanvasRenderingContext2D,
      x1: number, y1: number,
      x2: number, y2: number,
      tensionValue: number
    ) => {
      cContext.lineWidth = Math.max(3, 11 * (1 - tensionValue * 0.85));
      cContext.lineCap = 'round';

      // Tension color shift: shifts from deep venous crimson-black to bright neon blood-crimson when stretched!
      const r = Math.floor(125 + tensionValue * 130); // 125 to 255
      const g = Math.floor(12 * (1 - tensionValue));  // 12 to 0
      const b = Math.floor(22 * (1 - tensionValue));  // 22 to 0
      cContext.strokeStyle = `rgb(${r}, ${g}, ${b})`;

      // Connect with wobbly midpoint curves (elastic sagging under tension)
      cContext.beginPath();
      cContext.moveTo(x1, y1);
      const midPointX = (x1 + x2) / 2 + (Math.random() - 0.5) * (tensionValue * 12);
      const midPointY = (y1 + y2) / 2 + (Math.random() - 0.5) * (tensionValue * 12);
      cContext.quadraticCurveTo(midPointX, midPointY, x2, y2);
      cContext.stroke();

      // Meaty bubbles lining on the tentacle
      cContext.fillStyle = `rgb(${Math.max(10, r - 35)}, ${g}, ${b})`;
      const bubbles = 3;
      for (let j = 1; j <= bubbles; j++) {
        const t = j / (bubbles + 1);
        const bx = x1 + (x2 - x1) * t + (Math.random() - 0.5) * 3;
        const by = y1 + (y2 - y1) * t + (Math.random() - 0.5) * 3;
        cContext.beginPath();
        cContext.arc(bx, by, Math.max(1, 4.5 * (1 - tensionValue * 0.75)), 0, Math.PI * 2);
        cContext.fill();
      }
    };

    loop();

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [gameState, level]);

  // --- GESTURES/TOUCH CONTROLS ---

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left + cameraRef.current.x;
    const clickY = e.clientY - rect.top + cameraRef.current.y;

    const player = stateRef.current.player;

    // Check click distance on/near player slime to start Slingshot mode
    const distToPlayer = Math.hypot(clickX - player.x, clickY - player.y);
    
    // Slime trigger bounding area
    if (distToPlayer < 75) {
      stateRef.current.drag = {
        isDragging: true,
        startX: clickX,
        startY: clickY,
        currX: clickX,
        currY: clickY,
        mode: 'aim',
      };
      player.targetRadius = 24; // swell wobbly
      audio.playClick();
    } else {
      // Direct drag: Leash slime towards tap (crawling coordinate update)
      stateRef.current.drag = {
        isDragging: true,
        startX: clickX,
        startY: clickY,
        currX: clickX,
        currY: clickY,
        mode: 'direct',
      };
      
      // Pull player's velocity towards tap point immediately
      const angle = Math.atan2(clickY - player.y, clickX - player.x);
      const dist = Math.min(200, distToPlayer);
      player.vx += Math.cos(angle) * (dist * 0.08);
      player.vy += Math.sin(angle) * (dist * 0.08);
      audio.playJump();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const currX = e.clientX - rect.left + cameraRef.current.x;
    const currY = e.clientY - rect.top + cameraRef.current.y;

    const drag = stateRef.current.drag;
    const player = stateRef.current.player;

    if (drag.isDragging) {
      drag.currX = currX;
      drag.currY = currY;

      if (drag.mode === 'direct') {
        // Continuous crawler: slime moves towards finger smoothly
        const angle = Math.atan2(currY - player.y, currX - player.x);
        const dist = Math.hypot(currX - player.x, currY - player.y);
        
        if (dist > 30) {
          const speed = Math.min(5, dist * 0.06);
          player.vx += Math.cos(angle) * speed * 0.3;
          player.vy += Math.sin(angle) * speed * 0.3;
          player.targetRadius = 21;
        }
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = stateRef.current.drag;
    const player = stateRef.current.player;

    if (drag.isDragging) {
      if (drag.mode === 'aim') {
        // Launch Slingshot Leap!
        const dx = drag.currX - drag.startX;
        const dy = drag.currY - drag.startY;
        const dist = Math.hypot(dx, dy);

        if (dist > 15) {
          // Calculate elastic launch vector
          const maxDrag = 150;
          const cappedDist = Math.min(maxDrag, dist);
          
          // Releasing launches: Direct launches in direction of drag, Slingshot launches in opposite
          let launchAngle = Math.atan2(dy, dx);
          if (controlMode === ControlMode.SLINGSHOT) {
            launchAngle = Math.atan2(dy, dx) + Math.PI;
          }
          
          // Launch coefficients
          const launchPower = cappedDist * 0.16; // Velocity amplitude
          const vx = Math.cos(launchAngle) * launchPower;
          const vy = Math.sin(launchAngle) * launchPower;

          player.vx = vx;
          player.vy = vy;

          // Play Sound
          audio.playJump();

          // Visual stretch popback
          player.radius = player.targetRadius * 0.6; // shrinks briefly
          player.targetRadius = 20;

          // Spawn launch bubbles
          for (let i = 0; i < 8; i++) {
            const particleAngle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.5;
            stateRef.current.particles.push({
              x: player.x,
              y: player.y,
              vx: Math.cos(particleAngle) * (Math.random() * 4 + 2),
              vy: Math.sin(particleAngle) * (Math.random() * 4 + 2),
              color: '#34d399',
              radius: Math.random() * 3 + 2,
              alpha: 1,
              decay: 0.02,
              isGoo: true,
            });
          }

          // If holding a ripped arm projectile, release/throw it!
          if (player.heldArm) {
            audio.playThrow();
            
            // Spawn rotating bone projectile
            stateRef.current.projectiles.push({
              x: player.x + Math.cos(launchAngle) * 30,
              y: player.y + Math.sin(launchAngle) * 30,
              vx: Math.cos(launchAngle) * 16, // HIGH SPEED projectle
              vy: Math.sin(launchAngle) * 16,
              angle: Math.random() * Math.PI,
              rotationSpeed: 0.35 + Math.random() * 0.15,
              damage: 75,
              bounces: 0,
              side: player.heldArm.side,
              ownerColor: player.heldArm.ownerColor
            });

            player.heldArm = null; // empty hands!
            setHudData(prev => ({ ...prev, hasHeldArm: false }));
          }
        } else {
          player.targetRadius = 20;
        }
      } else {
        player.targetRadius = 20;
      }

      stateRef.current.drag.isDragging = false;
      stateRef.current.drag.mode = 'none';
    }
  };

  const restartLevel = () => {
    window.location.reload();
  };

  return (
    <div id="game-container" className="relative w-full h-full flex flex-col items-center bg-slate-950 overflow-hidden">
      
      {/* HEADER PANEL / HUD OVERLAY */}
      <div id="game-hud" className="absolute top-4 left-4 right-4 z-10 flex items-center justify-between pointer-events-none select-none">
        
        {/* Left Side: Slime Vital Stats */}
        <div className="flex gap-4 pointer-events-auto">
          <div className="px-5 py-3 rounded-2xl bg-slate-900/90 border border-emerald-500/30 shadow-[0_0_20px_rgba(16,185,129,0.1)] flex flex-col justify-center">
            <span className="text-[10px] uppercase tracking-wider text-emerald-400 font-mono font-bold">Здоровье Слизи</span>
            <div className="flex items-center gap-3 mt-1">
              <div className="w-32 h-3 bg-slate-950 rounded-full overflow-hidden border border-emerald-500/20">
                <div 
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-150"
                  style={{ width: `${hudData.health}%` }}
                />
              </div>
              <span className="text-sm font-bold font-mono text-emerald-300">{hudData.health}%</span>
            </div>
          </div>

          <div className="px-5 py-3 rounded-2xl bg-slate-900/90 border border-indigo-500/30 shadow-[0_0_20px_rgba(99,102,241,0.1)] flex flex-col justify-center">
            <span className="text-[10px] uppercase tracking-wider text-indigo-400 font-mono font-bold">Уровень</span>
            <span className="text-sm font-bold text-slate-100 flex items-center gap-2 mt-0.5">
              {level.id}: <span className="text-indigo-300">{level.name}</span>
            </span>
          </div>
        </div>

        {/* Right Side: Score, Enemies counter and Audio toggle */}
        <div className="flex items-center gap-4 pointer-events-auto">
          {hudData.hasHeldArm && (
            <div className="px-4 py-2 rounded-2xl bg-rose-950/80 border border-rose-500/40 text-rose-300 animate-pulse flex items-center gap-2 text-xs font-bold font-mono shadow-[0_0_15px_rgba(244,63,94,0.3)]">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              ОРУЖИЕ ГОТОВО! ПРЫГНИ ДЛЯ ВЫСТРЕЛА
            </div>
          )}

          <div className="px-5 py-3 rounded-2xl bg-slate-900/90 border border-orange-500/30 shadow-[0_0_20px_rgba(249,115,22,0.1)] flex flex-col items-end">
            <span className="text-[10px] uppercase tracking-wider text-orange-400 font-mono font-bold">Враги в Манеже</span>
            <span className="text-lg font-black font-mono text-orange-200 mt-0.5">
              {hudData.enemiesLeft} / {stateRef.current.totalEnemies}
            </span>
          </div>

          <div className="px-5 py-3 rounded-2xl bg-slate-900/90 border border-slate-700/60 shadow-lg flex flex-col items-end">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-mono font-bold">Счёт</span>
            <span className="text-lg font-black font-mono text-slate-200 mt-0.5">{hudData.score}</span>
          </div>

          <button
            id="btn-hud-control-toggle"
            onClick={() => {
              const nextMode = controlMode === ControlMode.DIRECT ? ControlMode.SLINGSHOT : ControlMode.DIRECT;
              localStorage.setItem('custom_control_mode_choice', nextMode);
              setControlMode(nextMode);
              audio.playClick();
            }}
            className="px-4 py-2.5 rounded-2xl bg-slate-900/90 border border-emerald-500/30 text-emerald-300 hover:border-emerald-400 hover:bg-slate-850 transition-all flex flex-col items-center justify-center cursor-pointer shadow-md"
            title="Сменить режим управления"
          >
            <span className="text-[8px] uppercase tracking-widest font-mono font-bold text-emerald-400 leading-none">Управление</span>
            <span className="text-[11px] font-mono font-black mt-1 leading-none">
              {controlMode === ControlMode.DIRECT ? '🎯 ПРЯМОЕ' : '🏹 POГATKA'}
            </span>
          </button>

          <button
            id="btn-hud-restart"
            onClick={restartLevel}
            className="p-3 rounded-2xl bg-slate-900/80 border border-slate-700/60 text-slate-300 hover:bg-slate-800 hover:text-white transition-all flex items-center justify-center cursor-pointer shadow-md"
            title="Перезапустить"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* INSTRUCTIONS MINI CHEAT-SHEET ON BOTTOM */}
      <div id="game-controls" className="absolute bottom-4 left-4 right-4 z-10 pointer-events-none select-none flex justify-center">
        <div className="px-6 py-3 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-md flex items-center gap-6 shadow-xl max-w-lg pointer-events-auto">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase text-emerald-400 font-bold tracking-wider font-mono">Жесты:</span>
            <span className="text-[11px] text-slate-300 mt-0.5 font-sans leading-relaxed">
              1. <b>{controlMode === ControlMode.DIRECT ? 'Тяни Слизь вперед' : 'Тяни Слизь назад'}</b> и отпускай для прыжка.<br/>
              2. <b>Подползай ближе</b>, чтобы схватить врага за руку.<br/>
              3. <b>Скачи с силой в сторону</b>, чтобы оторвать её!<br/>
              4. <b>Запусти прыжок</b>, чтобы швырнуть руку обратно во врагов!
            </span>
          </div>
        </div>
      </div>

      {/* GAME OVER CARD OVERLAY */}
      {gameState === GameState.GAME_OVER && (
        <div id="card-game-over" className="absolute inset-0 bg-slate-950/90 backdrop-blur-md z-30 flex flex-col items-center justify-center p-6 text-center animate-fade-in">
          <div className="p-8 rounded-3xl bg-slate-900 border border-rose-500/30 max-w-md w-full shadow-[0_0_50px_rgba(244,63,94,0.15)] flex flex-col items-center">
            <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 mb-5">
              <ShieldAlert className="w-8 h-8" />
            </div>
            
            <h2 className="text-3xl font-black text-rose-400 tracking-tight font-sans">Слизь Уничтожена!</h2>
            <p className="text-sm text-slate-400 mt-3 px-2 font-sans">
              Охранные роботы лабиринта вывели всю влагу из склизкого ядра. Попробуй использовать быстрые манёвры уклонения и швырять оторванные руки сильнее!
            </p>

            <button
              id="btn-loose-retry"
              onClick={restartLevel}
              className="mt-8 px-6 py-3 w-full rounded-2xl bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-bold transition-all flex items-center justify-center gap-3 shadow-[0_0_20px_rgba(244,63,94,0.4)] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" /> Попытаться Снова
            </button>
          </div>
        </div>
      )}

      {/* VICTORY LEVEL CLEAR CARD OVERLAY */}
      {gameState === GameState.VICTORY && (
        <div id="card-victory" className="absolute inset-0 bg-slate-950/90 backdrop-blur-md z-30 flex flex-col items-center justify-center p-6 text-center">
          <div className="p-8 rounded-3xl bg-slate-900 border border-emerald-500/30 max-w-md w-full shadow-[0_0_50px_rgba(16,185,129,0.15)] flex flex-col items-center animate-scale-up">
            <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-5">
              <Award className="w-8 h-8" />
            </div>

            <h2 className="text-3xl font-black text-emerald-400 tracking-tight font-sans">Миссия Выполнена!</h2>
            <p className="text-sm text-slate-400 mt-3 font-sans px-2">
              Ты идеально зачистил лабиринт от врагов, оторвал их клешни и доказал абсолютное превосходство склизкого разума!
            </p>

            <div className="mt-6 p-4 rounded-2xl bg-slate-950 border border-slate-800/80 w-full flex justify-around font-mono">
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-slate-400 uppercase font-bold">Очки</span>
                <span className="text-xl font-black text-emerald-300 mt-1">{stateRef.current.score}</span>
              </div>
              <div className="w-px h-10 bg-slate-800 self-center" />
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-slate-400 uppercase font-bold">Враги Устранены</span>
                <span className="text-xl font-black text-orange-400 mt-1">
                  {stateRef.current.enemiesKilled} / {stateRef.current.totalEnemies}
                </span>
              </div>
            </div>

            {onNextLevel && !isLastLevel ? (
              <button
                id="btn-victory-next"
                onClick={onNextLevel}
                className="mt-8 px-6 py-3.5 w-full rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-black tracking-wide transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.3)] cursor-pointer"
              >
                Следующий Уровень <ArrowRight className="w-4 h-4 stroke-[3]" />
              </button>
            ) : (
              <div className="mt-8 flex flex-col w-full gap-3">
                <div className="p-3.5 rounded-2xl bg-indigo-950/40 border border-indigo-500/30 text-indigo-300 text-xs font-bold font-sans">
                  🏆 Поздравляем! Ты полностью прошёл игру!
                </div>
                <button
                  id="btn-victory-restart"
                  onClick={() => window.location.reload()}
                  className="px-6 py-3 w-full rounded-2xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-bold transition-all flex items-center justify-center gap-3 shadow-md cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" /> Начать Заново
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* THE ACTUAL CANVAS NODE */}
      <canvas
        ref={canvasRef}
        className="w-full h-full block touch-none select-none cursor-crosshair bg-slate-900"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      />
    </div>
  );
};
