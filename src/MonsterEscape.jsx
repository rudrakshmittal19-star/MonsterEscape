// src/MonsterEscape.jsx
import React, { useEffect, useRef, useState } from "react";
import "./monster-escape.css";

/* ---------- CONFIG / DEFAULTS ---------- */
const DEFAULT_ROWS = 10;
const DEFAULT_COLS = 10;
const DEFAULT_GRID_SIZE = 10;
const DIFFICULTY_SETTINGS = {
  Easy: { monsters: 1, obstacles: 8 },
  Medium: { monsters: 3, obstacles: 12 },
  Hard: { monsters: 5, obstacles: 18 },
};
const ALGORITHMS = ["Floyd–Warshall", "Dijkstra", "BFS"];
const LOCAL_BEST_KEY = "monster_escape_best_ms_v1";
const LOCAL_LEADERBOARD_KEY = "monster_escape_leaderboard_v1";

function idx(r, c, cols = DEFAULT_COLS) { return r * cols + c; }
function rc(i, cols = DEFAULT_COLS) { return [Math.floor(i / cols), i % cols]; }
const INF = 1e9;
function randomInt(max) { return Math.floor(Math.random() * max); }

function beep(freq = 440, len = 0.07) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + len);
    setTimeout(() => { o.stop(); ctx.close(); }, len * 1000 + 20);
  } catch (e) { /* ignore */ }
}

/* ---------- PATHFINDING HELPERS ---------- */
function buildNeighbors(rows, cols, obstacles) {
  const V = rows * cols;
  const neighbors = Array.from({ length: V }, () => []);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = idx(r, c, cols);
      if (obstacles.has(u)) continue;
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      for (const [dr,dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const v = idx(nr, nc, cols);
        if (obstacles.has(v)) continue;
        neighbors[u].push(v);
      }
    }
  }
  return neighbors;
}

function bfsPath(rows, cols, obstacles, start, goal) {
  if (start === goal) return [];
  const neighbors = buildNeighbors(rows, cols, obstacles);
  const V = rows * cols;
  const q = [start];
  const prev = new Int32Array(V).fill(-1);
  prev[start] = -2;
  while (q.length) {
    const u = q.shift();
    for (const v of neighbors[u]) {
      if (prev[v] !== -1) continue;
      prev[v] = u;
      if (v === goal) {
        const path = [];
        let cur = goal;
        while (prev[cur] >= 0) { path.push(cur); cur = prev[cur]; }
        path.reverse();
        return path;
      }
      q.push(v);
    }
  }
  return null;
}

class MinPQ {
  constructor() { this.arr = []; }
  push(item, pr) { this.arr.push({ item, pr }); this.arr.sort((a,b)=>a.pr-b.pr); }
  pop() { return this.arr.shift()?.item; }
  isEmpty() { return this.arr.length === 0; }
}
function dijkstraPath(rows, cols, obstacles, start, goal) {
  if (start === goal) return [];
  const neighbors = buildNeighbors(rows, cols, obstacles);
  const V = rows * cols;
  const dist = new Float64Array(V).fill(Infinity);
  const prev = new Int32Array(V).fill(-1);
  const pq = new MinPQ();
  dist[start] = 0;
  pq.push(start, 0);
  while (!pq.isEmpty()) {
    const u = pq.pop();
    if (u === goal) break;
    for (const v of neighbors[u]) {
      const nd = dist[u] + 1;
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        pq.push(v, nd);
      }
    }
  }
  if (!isFinite(dist[goal])) return null;
  const path = [];
  let cur = goal;
  while (prev[cur] >= 0) { path.push(cur); cur = prev[cur]; }
  path.reverse();
  return path;
}

/* ---------- FLOYD–WARSHALL ---------- */
function buildFW(rows, cols, obstacles) {
  const n = rows * cols;
  const dist = Array.from({ length: n }, () => new Array(n).fill(INF));
  const nextHop = Array.from({ length: n }, () => new Array(n).fill(-1));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = idx(r, c, cols);
      if (obstacles.has(u)) continue;
      dist[u][u] = 0;
      nextHop[u][u] = u;
      const neigh = [[1,0],[-1,0],[0,1],[0,-1]];
      for (const [dr, dc] of neigh) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const v = idx(nr, nc, cols);
        if (obstacles.has(v)) continue;
        dist[u][v] = 1;
        nextHop[u][v] = v;
      }
    }
  }

  for (let k = 0; k < n; k++) {
    if (obstacles.has(k)) continue;
    for (let i = 0; i < n; i++) {
      if (dist[i][k] === INF) continue;
      const di = dist[i];
      const nk = dist[k];
      const nhi = nextHop[i];
      for (let j = 0; j < n; j++) {
        const through = di[k] + nk[j];
        if (through < di[j]) {
          di[j] = through;
          nhi[j] = nhi[k];
        }
      }
    }
  }

  return { dist, nextHop };
}

/* ---------- COMPONENT ---------- */
export default function MonsterEscape() {
  const rows = DEFAULT_ROWS;
  const cols = DEFAULT_COLS;
  const totalCells = rows * cols;

  const [phase, setPhase] = useState("menu");
  const [difficulty, setDifficulty] = useState("Medium");
  const [algorithm, setAlgorithm] = useState(ALGORITHMS[0]);
  const [avatar, setAvatar] = useState("⚔️");

  const [obstacles, setObstacles] = useState(new Set());
  const [player, setPlayer] = useState(0);
  const [monsters, setMonsters] = useState([]);
  const [safeZone, setSafeZone] = useState(null);
  const [fwData, setFwData] = useState(null);
  const [algoMs, setAlgoMs] = useState(null);

  const [running, setRunning] = useState(false);
  const tickRef = useRef(null);
  const lastTickTs = useRef(performance.now());
  const [elapsedMs, setElapsedMs] = useState(0);
  const startTs = useRef(null);
  const [bestMs, setBestMs] = useState(() => {
    const v = localStorage.getItem(LOCAL_BEST_KEY); return v ? parseInt(v,10) : null;
  });
  const [leaderboard, setLeaderboard] = useState(() => {
    const v = localStorage.getItem(LOCAL_LEADERBOARD_KEY); return v ? JSON.parse(v) : [];
  });
  const [score, setScore] = useState(0);
  const [lastMsg, setLastMsg] = useState("Choose settings and Start!");

  const MOVE_INTERVAL = 200;
  const SAFE_ZONE_BONUS = 5000;

  /* ---------- init run ---------- */
  function initRun() {
    const dcfg = DIFFICULTY_SETTINGS[difficulty] || DIFFICULTY_SETTINGS.Medium;
    const numObstacles = dcfg.obstacles;
    const numMonsters = dcfg.monsters;

    const obs = new Set();
    while (obs.size < numObstacles) obs.add(randomInt(totalCells));

    let p = randomInt(totalCells);
    while (obs.has(p)) p = randomInt(totalCells);

    let sz = randomInt(totalCells);
    while (obs.has(sz) || sz === p) sz = randomInt(totalCells);

    const mons = [];
    while (mons.length < numMonsters) {
      let m = randomInt(totalCells);
      if (m === p || m === sz) continue;
      if (obs.has(m)) continue;
      if (mons.some(x => x.pos === m)) continue;
      const baseSpeed = 1 + Math.floor(Math.random() * 2);
      const delayChance = Math.random() * 0.4;
      mons.push({ pos: m, speed: baseSpeed, delayChance, moveCounter: 0, isBoss: false });
    }

    if (difficulty === "Hard") {
      let b = randomInt(totalCells);
      while (obs.has(b) || b === p || b === sz || mons.some(x => x.pos === b)) b = randomInt(totalCells);
      mons.push({ pos: b, speed: 1, delayChance: 0.15, moveCounter: 0, isBoss: true });
    }

    setObstacles(obs);
    setPlayer(p);
    setSafeZone(sz);
    setMonsters(mons);

    if (algorithm === "Floyd–Warshall") {
      const t0 = performance.now();
      const data = buildFW(rows, cols, obs);
      const t1 = performance.now();
      setFwData(data);
      setAlgoMs(Math.round(t1 - t0));
    } else {
      setFwData(null);
      setAlgoMs(null);
    }

    startTs.current = performance.now();
    setElapsedMs(0);
    setScore(0);
    setRunning(true);
    setPhase("running");
    setLastMsg("Run! Survive as long as you can.");
    lastTickTs.current = performance.now();
    if (tickRef.current) cancelAnimationFrame(tickRef.current);
    tickRef.current = requestAnimationFrame(gameTick);
  }

  /* ---------- computeNextStep (FIXED) ---------- */
  // This function now:
  // - defensively checks nextHop for -1/undefined
  // - falls back to BFS/Dijkstra if FW returns no valid hop
  // - for boss: two-step logic remains
  function computeNextStep(monPos, playerPos, obstaclesSet, fwDataLocal, algo, rows, cols, isBoss=false) {
    if (monPos === playerPos) return monPos;
    // If the monster or player are on obstacles somehow, don't move
    if (obstaclesSet.has(monPos) || obstaclesSet.has(playerPos)) return monPos;

    if (algo === "Floyd–Warshall" && fwDataLocal) {
      let nh = fwDataLocal.nextHop[monPos]?.[playerPos];
      // Defensive: if nh is undefined or -1, try fallback BFS (there might be a path but FW table wasn't set)
      if (nh === -1 || nh === undefined) {
        const fallback = bfsPath(rows, cols, obstaclesSet, monPos, playerPos);
        if (fallback && fallback.length > 0) {
          // boss two-step
          if (isBoss && fallback.length > 1) return fallback[1];
          return fallback[0];
        }
        // otherwise no path
        return monPos;
      }
      // boss: try two-step with some randomness
      if (isBoss) {
        const second = fwDataLocal.nextHop[nh]?.[playerPos];
        if (Math.random() < 0.25 && second !== -1 && second !== undefined) return second;
      }
      return nh === -1 ? monPos : nh;
    } else if (algo === "Dijkstra") {
      const path = dijkstraPath(rows, cols, obstaclesSet, monPos, playerPos);
      if (!path || path.length === 0) return monPos;
      if (isBoss && path.length > 1) return path[1];
      return path[0];
    } else { // BFS
      const path = bfsPath(rows, cols, obstaclesSet, monPos, playerPos);
      if (!path || path.length === 0) return monPos;
      if (isBoss && path.length > 1) return path[1];
      return path[0];
    }
  }

  /* ---------- helper: moveAllMonstersOnce (used both by tick and immediately after player move) ---------- */
  function moveAllMonstersOnce(currentPlayer) {
    // compute moves synchronously and return new monsters array and collision flag
    let collided = false;
    const newMons = monsters.map(mon => {
      const mc = mon.moveCounter + 1;
      let newPos = mon.pos;
      if (mc % mon.speed === 0) {
        if (Math.random() < mon.delayChance) {
          // skip move
        } else {
          const step = computeNextStep(mon.pos, currentPlayer, obstacles, fwData, algorithm, rows, cols, mon.isBoss);
          if (step !== null && step !== undefined) newPos = step;
        }
      }
      if (newPos === currentPlayer) collided = true;
      return { ...mon, pos: newPos, moveCounter: mc };
    });
    return { newMons, collided };
  }

  /* ---------- Tick loop ---------- */
  function gameTick() {
    if (!running) return;
    const now = performance.now();
    const dt = now - lastTickTs.current;
    if (dt >= MOVE_INTERVAL) {
      // update elapsed
      setElapsedMs(now - startTs.current);

      // move monsters via helper
      const { newMons, collided } = moveAllMonstersOnce(player);
      setMonsters(newMons);

      if (collided) {
        onGameOver("A monster reached you!");
        return;
      }

      // safe zone check
      if (safeZone != null && player === safeZone) {
        setScore(s => s + SAFE_ZONE_BONUS);
        let newSZ = randomInt(totalCells);
        while (obstacles.has(newSZ) || newSZ === player || newMons.some(m => m.pos === newSZ)) newSZ = randomInt(totalCells);
        setSafeZone(newSZ);
        beep(880, 0.08);
      }

      setScore(Math.floor(now - startTs.current)); // base score is elapsed ms
      lastTickTs.current = now;
    }
    tickRef.current = requestAnimationFrame(gameTick);
  }

  /* ---------- player keyboard movement: now triggers immediate monster response ---------- */
  useEffect(() => {
    function onKey(e) {
      if (phase !== "running" || !running) return;
      const [r, c] = rc(player, cols);
      let nr = r, nc = c;
      if (e.key === "w" || e.key === "ArrowUp") nr--;
      else if (e.key === "s" || e.key === "ArrowDown") nr++;
      else if (e.key === "a" || e.key === "ArrowLeft") nc--;
      else if (e.key === "d" || e.key === "ArrowRight") nc++;
      else return;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) return;
      const newPos = idx(nr, nc, cols);
      if (obstacles.has(newPos)) return;

      // move player
      setPlayer(newPos);
      beep(600, 0.05);

      // IMMEDIATE: after player moves, have monsters attempt one responsive move so chasing feels tight
      // Use the helper to compute new monster positions synchronously
      const { newMons, collided } = (() => {
        let collidedLocal = false;
        const arr = monsters.map(mon => {
          const mc = mon.moveCounter + 1;
          let newP = mon.pos;
          if (mc % mon.speed === 0) {
            if (Math.random() < mon.delayChance) {
            } else {
              const st = computeNextStep(mon.pos, newPos, obstacles, fwData, algorithm, rows, cols, mon.isBoss);
              if (st !== null && st !== undefined) newP = st;
            }
          }
          if (newP === newPos) collidedLocal = true;
          return { ...mon, pos: newP, moveCounter: mc };
        });
        return { newMons: arr, collided: collidedLocal };
      })();

      setMonsters(newMons);
      if (collided) {
        onGameOver("A monster moved onto you after your move!");
        return;
      }

      // If player stepped into safe zone, handle it immediately
      if (safeZone != null && newPos === safeZone) {
        setScore(s => s + SAFE_ZONE_BONUS);
        let newSZ = randomInt(totalCells);
        while (obstacles.has(newSZ) || newSZ === newPos || monsters.some(m => m.pos === newSZ)) newSZ = randomInt(totalCells);
        setSafeZone(newSZ);
        beep(880, 0.08);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [player, phase, running, obstacles, monsters, fwData, algorithm]); // eslint-disable-line

  /* ---------- Game over ---------- */
  function onGameOver(reason = "Game Over") {
    setRunning(false);
    setPhase("gameover");
    setLastMsg(reason);
    const finalMs = Math.floor(performance.now() - startTs.current) + score;
    const prevBest = bestMs;
    if (prevBest === null || finalMs > prevBest) {
      localStorage.setItem(LOCAL_BEST_KEY, String(finalMs));
      setBestMs(finalMs);
    }
    const lb = JSON.parse(localStorage.getItem(LOCAL_LEADERBOARD_KEY) || "[]");
    const entry = { when: new Date().toISOString(), ms: finalMs, difficulty, avatar };
    lb.push(entry);
    lb.sort((a,b)=>b.ms-a.ms);
    const trimmed = lb.slice(0,10);
    localStorage.setItem(LOCAL_LEADERBOARD_KEY, JSON.stringify(trimmed));
    setLeaderboard(trimmed);
    beep(220, 0.2);
    if (tickRef.current) cancelAnimationFrame(tickRef.current);
  }

  function resetToMenu() {
    setRunning(false);
    if (tickRef.current) cancelAnimationFrame(tickRef.current);
    setPhase("menu");
    setLastMsg("Choose settings and Start!");
  }

  function formatTime(ms) {
    if (!ms && ms !== 0) return "--:--.--";
    const totalHundredths = Math.floor(ms / 10);
    const hundredths = totalHundredths % 100;
    const totalSeconds = Math.floor(totalHundredths / 100);
    const seconds = totalSeconds % 60;
    const minutes = Math.floor(totalSeconds / 60);
    const pad = (v, n=2) => String(v).padStart(n,'0');
    return `${pad(minutes)}:${pad(seconds)}.${pad(hundredths,2)}`;
  }

  function onStart() { initRun(); }
  function onQuit() { window.location.reload(); }

  function cellContent(i) {
    if (player === i) return avatar;
    const m = monsters.find(x => x.pos === i);
    if (m) return m.isBoss ? "👹" : "🐲";
    if (obstacles.has(i)) return null;
    if (safeZone === i) return "🟩";
    return null;
  }

  useEffect(() => {
    if (phase !== "running") return;
    if (monsters.some(m => m.pos === player)) {
      onGameOver("A monster reached you!");
    }
  }, [monsters, player]); // eslint-disable-line

  return (
    <div className="me-app">
      <header className="me-header">
        <h1>Monster Escape</h1>
        <p className="me-tag">Real-time pathfinding demo — {algorithm}</p>
      </header>

      {phase === "menu" && (
        <div className="me-menu">
          <div className="menu-card">
            <h2>Welcome to Monster Escape</h2>
            <p>Survive as long as possible. Use <strong>W/A/S/D</strong> or arrow keys to move.</p>

            <div className="menu-row">
              <label>Difficulty:</label>
              <select value={difficulty} onChange={e=>setDifficulty(e.target.value)}>
                {Object.keys(DIFFICULTY_SETTINGS).map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>

            <div className="menu-row">
              <label>Avatar:</label>
              <div className="avatar-choices">
                {["⚔️","🧙","🏹"].map(a => (
                  <button key={a} className={`avatar-btn ${avatar===a ? "sel":""}`} onClick={()=>setAvatar(a)}>{a}</button>
                ))}
              </div>
            </div>

            <div className="menu-row">
              <label>Pathfinding:</label>
              <select value={algorithm} onChange={e=>setAlgorithm(e.target.value)}>
                {ALGORITHMS.map(al => <option key={al} value={al}>{al}</option>)}
              </select>
            </div>

            <div className="menu-row">
              <button className="me-btn primary" onClick={onStart}>Start Game</button>
              <button className="me-btn" onClick={onQuit}>Quit</button>
            </div>

            <div className="menu-instructions">
              <h4>Instructions</h4>
              <ul>
                <li>Avoid the monsters. They chase you using the selected pathfinding algorithm.</li>
                <li>Reach the green square 🟩 (safe zone) to get a time bonus (and it moves).</li>
                <li>Hard mode may spawn a boss (👹) with smarter moves.</li>
                <li>Try to beat your best time — stored locally.</li>
              </ul>
            </div>

            <div style={{ marginTop: 8, fontSize: 13 }}>Tip: Floyd–Warshall precomputes all pairs (good for many monsters). Dijkstra/BFS compute per-query.</div>
          </div>
        </div>
      )}

      {phase === "running" && (
        <div className="me-main">
          <div className="me-grid" style={{
            gridTemplateColumns: `repeat(${cols}, 36px)`,
            gridTemplateRows: `repeat(${rows}, 36px)`
          }}>
            {Array.from({ length: totalCells }, (_, i) => {
              const isObs = obstacles.has(i);
              const isPlayer = player === i;
              const isSZ = safeZone === i;
              const m = monsters.find(x => x.pos === i);
              const cls = [
                "me-cell",
                isObs ? "obstacle" : "",
                isPlayer ? "player" : "",
                m ? (m.isBoss ? "monster boss" : "monster") : "",
                isSZ ? "safezone" : ""
              ].join(" ");
              return <div key={i} className={cls} data-index={i}>{cellContent(i)}</div>;
            })}
          </div>

          <aside className="me-side">
            <div className="me-panel">
              <div><strong>Status:</strong> {running ? "Running" : "Paused"}</div>
              <div style={{ marginTop:8 }}>
                <div><strong>Time:</strong> {formatTime(elapsedMs)}</div>
                <div><strong>Score:</strong> {Math.floor(score)}</div>
                <div><strong>Best:</strong> {bestMs ? formatTime(bestMs) : "--:--.--"}</div>
                <div><strong>Algorithm time:</strong> {algoMs !== null ? `${algoMs} ms` : "—"}</div>
              </div>
              <div className="me-buttons" style={{ marginTop: 12 }}>
                <button className="me-btn" onClick={() => { setRunning(r=>!r); if (!running) { startTs.current = performance.now() - elapsedMs; lastTickTs.current = performance.now(); tickRef.current = requestAnimationFrame(gameTick); } else { if (tickRef.current) cancelAnimationFrame(tickRef.current); } }}>{running ? "Pause" : "Resume"}</button>
                <button className="me-btn" onClick={resetToMenu}>Quit to Menu</button>
                <button className="me-btn primary" onClick={() => onGameOver("You gave up!")}>End Run</button>
              </div>

              <div className="me-legend" style={{ marginTop: 12 }}>
                <div><span className="legend avatar-box">{avatar}</span> Player</div>
                <div><span className="legend monster-box"></span> Monster</div>
                <div><span className="legend boss-box"></span> Boss</div>
                <div><span className="legend obstacle-box"></span> Obstacle</div>
                <div><span className="legend safe-box"></span> Safe Zone</div>
                <div style={{ marginTop:8, fontSize:13, color:"#555" }}>{rows}×{cols} grid • Monsters: {monsters.length}</div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {phase === "gameover" && (
        <div className="me-gameover">
          <div className="gameover-card">
            <h2>Game Over</h2>
            <p>{lastMsg}</p>
            <div><strong>Your time:</strong> {formatTime(Math.floor(performance.now() - startTs.current))}</div>
            <div><strong>Score:</strong> {Math.floor(score)}</div>
            <div style={{ marginTop: 8 }}>
              <button className="me-btn primary" onClick={initRun}>Play Again</button>
              <button className="me-btn" onClick={resetToMenu}>Back to Menu</button>
            </div>

            <div className="leaderboard">
              <h4>Leaderboard</h4>
              <ol>
                {leaderboard.length === 0 && <li>No scores yet</li>}
                {leaderboard.map((e, i) => (
                  <li key={i}>
                    <strong>{e.avatar || "?"}</strong> {formatTime(e.ms)} — {e.difficulty} — <em>{new Date(e.when).toLocaleString()}</em>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}

      <footer className="me-footer">Controls: W/A/S/D or Arrow keys • Avatar: {avatar}</footer>
    </div>
  );
}
