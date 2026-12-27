// Contoh giliran: merangkai klip jadi satu serangan. Sistem pertarungan nanti bisa memakai pola yang sama.
const REACH = 1.35; // jarak berhenti di depan sasaran, dalam meter
let turn = 0;

const enemiesOf = ({ actors }) => Object.values(actors).filter(({ cast }) => cast.side === "enemy");

/** Titik di depan sasaran, di garis menuju penyerang. */
function spotBefore(target, attacker) {
  const dx = attacker.at[0] - target.at[0], dz = attacker.at[2] - target.at[2];
  const gap = (REACH + target.model.box.max[2] * 0.4) / Math.hypot(dx, dz);
  return [target.at[0] + dx * gap, target.at[2] + dz * gap];
}

async function strike(attacker, clip, target) {
  attacker.face(target);
  const { impact, end } = attacker.play(clip);
  await impact;
  target.play("Hit");
  await end;
}

async function goHome(actor, clip, seconds) {
  actor.play(clip);
  await actor.moveTo([actor.home.at[0], actor.home.at[2]], seconds);
  actor.play("Idle");
  actor.turn = actor.home.turn;
}

export async function heroTurn(stage) {
  const { hossei } = stage.actors;
  const enemies = enemiesOf(stage);
  const target = enemies[turn++ % enemies.length];
  hossei.play("Run");
  await hossei.moveTo(spotBefore(target, hossei), 0.55);
  await strike(hossei, "Slash", target);
  await goHome(hossei, "Run", 0.8);
}

export async function enemyTurn(stage) {
  const { hossei } = stage.actors;
  for (const enemy of enemiesOf(stage)) {
    await enemy.moveTo(spotBefore(hossei, enemy), 0.35);
    await strike(enemy, "Attack", hossei);
    await goHome(enemy, "Idle", 0.45);
  }
}
