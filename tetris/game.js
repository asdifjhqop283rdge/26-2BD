'use strict';

/* ================================================================
 * Tetris — 10 x 20 보드, 7종 테트로미노, 벽킥, 점수/레벨, 다음 블록
 * 키보드: ◀▶ 이동 / ▲·X 시계 회전 / Z 반시계 회전
 *         ▼ 소프트 드롭 / Space 하드 드롭 / P 일시정지
 * ================================================================ */

var COLS = 10;
var ROWS = 20;
var BLOCK = 30;           // 메인 보드 셀 크기(px): 300 x 600 캔버스
var NEXT_BLOCK = 30;      // 미리보기 셀 크기(px)
var LINES_PER_LEVEL = 10;

/* 테트로미노 정의 (행렬). 색상은 종류별 고정. */
var SHAPES = {
  I: {
    color: '#00d5e8',
    matrix: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ]
  },
  O: {
    color: '#f7e733',
    matrix: [
      [1, 1],
      [1, 1]
    ]
  },
  T: {
    color: '#b84ae0',
    matrix: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0]
    ]
  },
  S: {
    color: '#3ae374',
    matrix: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0]
    ]
  },
  Z: {
    color: '#ff4757',
    matrix: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0]
    ]
  },
  J: {
    color: '#4a7dff',
    matrix: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0]
    ]
  },
  L: {
    color: '#ffa502',
    matrix: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0]
    ]
  }
};

var TYPES = Object.keys(SHAPES);

/* 가이드라인 점수: 1줄 100 / 2줄 300 / 3줄 500 / 4줄(테트리스) 800 × 레벨 */
var LINE_SCORES = [0, 100, 300, 500, 800];

/* 벽킥 오프셋: 제자리 → 좌우 → 더 멀리 → 위쪽 보정 순으로 시도 */
var WALL_KICKS = [
  [0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0],
  [0, -1], [-1, -1], [1, -1], [0, 1]
];

/* ---------------- DOM ---------------- */
var boardCanvas = document.getElementById('board');
var nextCanvas = document.getElementById('next');
var boardCtx = boardCanvas.getContext('2d');
var nextCtx = nextCanvas.getContext('2d');

var scoreEl = document.getElementById('score');
var levelEl = document.getElementById('level');
var linesEl = document.getElementById('lines');
var overlayEl = document.getElementById('overlay');
var overlayTitleEl = document.getElementById('overlay-title');
var overlayTextEl = document.getElementById('overlay-text');
var pauseBadgeEl = document.getElementById('pause-badge');
var btnRestart = document.getElementById('btn-restart');
var btnPause = document.getElementById('btn-pause');
var btnOverlayRestart = document.getElementById('btn-overlay-restart');

/* ---------------- 상태 ---------------- */
var grid;               // ROWS x COLS, 각 셀 null 또는 테트로미노 종류 문자
var current;            // { type, matrix, x, y }
var nextType;
var queue = [];         // 7-bag 대기열
var score = 0;
var lines = 0;
var level = 1;
var state = 'ready';    // 'playing' | 'paused' | 'gameover'
var softDropping = false;
var lastTime = 0;
var dropCounter = 0;

/* ---------------- 유틸 ---------------- */
function emptyRow() {
  return new Array(COLS).fill(null);
}

function cloneMatrix(matrix) {
  return matrix.map(function (row) { return row.slice(); });
}

/* 7-bag: 7종을 섞어 한 번씩 모두 나오게 한 뒤 다시 섞는다. */
function refillQueue() {
  var bag = TYPES.slice();
  for (var i = bag.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  queue = queue.concat(bag);
}

function drawNextType() {
  if (queue.length === 0) refillQueue();
  return queue.shift();
}

/* 레벨이 오를수록 낙하 간격을 줄인다 (최소 80ms). */
function baseDropInterval() {
  return Math.max(80, 1000 - (level - 1) * 80);
}

function currentDropInterval() {
  if (softDropping) return Math.min(50, baseDropInterval());
  return baseDropInterval();
}

/* ---------------- 충돌 판정 ---------------- */
/* matrix의 채워진 셀만 검사한다. 보드 위(y<0)는 허용, 벽/바닥/기존 블록과 겹치면 충돌. */
function collides(matrix, px, py) {
  for (var y = 0; y < matrix.length; y++) {
    for (var x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue;
      var bx = px + x;
      var by = py + y;
      if (bx < 0 || bx >= COLS || by >= ROWS) return true;
      if (by >= 0 && grid[by][bx]) return true;
    }
  }
  return false;
}

/* ---------------- 생성 / 회전 / 이동 ---------------- */
function spawnPiece(type) {
  var matrix = cloneMatrix(SHAPES[type].matrix);
  var piece = {
    type: type,
    matrix: matrix,
    x: Math.floor((COLS - matrix[0].length) / 2),
    y: type === 'I' ? -1 : 0
  };
  if (collides(piece.matrix, piece.x, piece.y)) {
    piece.y -= 1;
  }
  return piece;
}

function rotateMatrix(matrix, direction) {
  /* direction: 1 = 시계 방향, -1 = 반시계 방향 (정사각 행렬 전치 후 행 뒤집기) */
  var n = matrix.length;
  var rotated = [];
  var x, y;
  for (y = 0; y < n; y++) {
    var row = [];
    for (x = 0; x < n; x++) {
      if (direction === 1) {
        row.push(matrix[n - 1 - x][y]);
      } else {
        row.push(matrix[x][n - 1 - y]);
      }
    }
    rotated.push(row);
  }
  return rotated;
}

function rotatePiece(direction) {
  if (!current || current.type === 'O') return;
  var rotated = rotateMatrix(current.matrix, direction);
  for (var i = 0; i < WALL_KICKS.length; i++) {
    var dx = WALL_KICKS[i][0];
    var dy = WALL_KICKS[i][1];
    if (!collides(rotated, current.x + dx, current.y + dy)) {
      current.matrix = rotated;
      current.x += dx;
      current.y += dy;
      return;
    }
  }
}

function movePiece(dx) {
  if (!current) return;
  if (!collides(current.matrix, current.x + dx, current.y)) {
    current.x += dx;
  }
}

/* 고스트 피스: 현재 블록이 떨어질 가장 낮은 위치의 y */
function ghostY() {
  var y = current.y;
  while (!collides(current.matrix, current.x, y + 1)) y++;
  return y;
}

/* ---------------- 고정 / 라인 클리어 ---------------- */
function lockPiece() {
  var m = current.matrix;
  for (var y = 0; y < m.length; y++) {
    for (var x = 0; x < m[y].length; x++) {
      if (!m[y][x]) continue;
      var by = current.y + y;
      var bx = current.x + x;
      if (by < 0) {
        gameOver();
        return;
      }
      grid[by][bx] = current.type;
    }
  }
  clearLines();
  current = spawnPiece(nextType);
  nextType = drawNextType();
  if (collides(current.matrix, current.x, current.y)) {
    gameOver();
  }
  dropCounter = 0;
}

function clearLines() {
  var cleared = 0;
  var remaining = [];
  for (var y = 0; y < ROWS; y++) {
    var full = grid[y].every(function (cell) { return cell !== null; });
    if (full) {
      cleared++;
    } else {
      remaining.push(grid[y]);
    }
  }
  if (cleared === 0) return;

  while (remaining.length < ROWS) remaining.unshift(emptyRow());
  grid = remaining;

  lines += cleared;
  score += LINE_SCORES[cleared] * level;

  var newLevel = Math.floor(lines / LINES_PER_LEVEL) + 1;
  if (newLevel !== level) {
    level = newLevel;
  }
  updateStats();
}

/* 한 칸 아래로 내린다. 내려갈 수 없으면 고정한다. */
function stepDown() {
  if (!collides(current.matrix, current.x, current.y + 1)) {
    current.y++;
    if (softDropping) score += 1;
  } else {
    lockPiece();
  }
}

function hardDrop() {
  if (!current) return;
  var distance = 0;
  while (!collides(current.matrix, current.x, current.y + 1)) {
    current.y++;
    distance++;
  }
  score += distance * 2;
  lockPiece();
  updateStats();
}

/* ---------------- 게임 흐름 ---------------- */
function resetGame() {
  grid = [];
  for (var y = 0; y < ROWS; y++) grid.push(emptyRow());
  queue = [];
  score = 0;
  lines = 0;
  level = 1;
  softDropping = false;
  dropCounter = 0;

  current = spawnPiece(drawNextType());
  nextType = drawNextType();
  state = 'playing';

  overlayEl.hidden = true;
  pauseBadgeEl.hidden = true;
  btnPause.textContent = '일시정지 (P)';
  updateStats();
  draw();
}

function gameOver() {
  state = 'gameover';
  overlayTitleEl.textContent = '게임 오버';
  overlayTextEl.textContent = '최종 점수: ' + score.toLocaleString() + '점 · ' + lines + '줄';
  overlayEl.hidden = false;
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    pauseBadgeEl.hidden = false;
    btnPause.textContent = '계속하기 (P)';
  } else if (state === 'paused') {
    state = 'playing';
    pauseBadgeEl.hidden = true;
    btnPause.textContent = '일시정지 (P)';
    lastTime = performance.now();
  }
}

function updateStats() {
  scoreEl.textContent = score.toLocaleString();
  levelEl.textContent = level;
  linesEl.textContent = lines;
}

/* ---------------- 그리기 ---------------- */
function roundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    /* roundRect 미지원 브라우저(Safari 구버전 등) 폴백 */
    ctx.rect(x, y, w, h);
  }
}

function drawCell(ctx, x, y, size, type, alpha) {
  var color = SHAPES[type].color;
  ctx.save();
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  ctx.fillStyle = color;
  roundedRectPath(ctx, x * size + 1, y * size + 1, size - 2, size - 2, 4);
  ctx.fill();
  /* 윗부분 하이라이트로 입체감 */
  ctx.globalAlpha = (alpha === undefined ? 1 : alpha) * 0.35;
  ctx.fillStyle = '#ffffff';
  roundedRectPath(ctx, x * size + 1, y * size + 1, size - 2, (size - 2) / 3, 4);
  ctx.fill();
  ctx.restore();
}

function drawBoardGrid() {
  boardCtx.strokeStyle = 'rgba(255,255,255,0.06)';
  boardCtx.lineWidth = 1;
  boardCtx.beginPath();
  for (var x = 1; x < COLS; x++) {
    boardCtx.moveTo(x * BLOCK + 0.5, 0);
    boardCtx.lineTo(x * BLOCK + 0.5, ROWS * BLOCK);
  }
  for (var y = 1; y < ROWS; y++) {
    boardCtx.moveTo(0, y * BLOCK + 0.5);
    boardCtx.lineTo(COLS * BLOCK, y * BLOCK + 0.5);
  }
  boardCtx.stroke();
}

function drawPiece(ctx, piece, px, py, size, alpha) {
  var m = piece.matrix;
  for (var y = 0; y < m.length; y++) {
    for (var x = 0; x < m[y].length; x++) {
      if (!m[y][x]) continue;
      var by = py + y;
      if (by < 0) continue;
      drawCell(ctx, px + x, by, size, piece.type, alpha);
    }
  }
}

function draw() {
  boardCtx.clearRect(0, 0, COLS * BLOCK, ROWS * BLOCK);
  boardCtx.fillStyle = '#0b0e20';
  boardCtx.fillRect(0, 0, COLS * BLOCK, ROWS * BLOCK);
  drawBoardGrid();

  /* 고정된 블록 */
  for (var y = 0; y < ROWS; y++) {
    for (var x = 0; x < COLS; x++) {
      if (grid[y][x]) drawCell(boardCtx, x, y, BLOCK, grid[y][x]);
    }
  }

  if (current && state !== 'gameover') {
    /* 고스트 피스 (반투명) */
    var gy = ghostY();
    if (gy !== current.y) {
      drawPiece(boardCtx, current, current.x, gy, BLOCK, 0.25);
    }
    drawPiece(boardCtx, current, current.x, current.y, BLOCK);
  }

  drawNext();
}

function drawNext() {
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  if (!nextType) return;

  var matrix = SHAPES[nextType].matrix;
  /* 빈 행/열을 제거해 가운데에 그리도록 실제 점유 범위 계산 */
  var minX = COLS, maxX = -1, minY = ROWS, maxY = -1;
  matrix.forEach(function (row, y) {
    row.forEach(function (cell, x) {
      if (cell) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    });
  });
  var w = (maxX - minX + 1) * NEXT_BLOCK;
  var h = (maxY - minY + 1) * NEXT_BLOCK;
  var offsetX = (nextCanvas.width - w) / 2 / NEXT_BLOCK - minX;
  var offsetY = (nextCanvas.height - h) / 2 / NEXT_BLOCK - minY;

  drawPiece(nextCtx, { type: nextType, matrix: matrix }, offsetX, offsetY, NEXT_BLOCK);
}

/* ---------------- 메인 루프 ---------------- */
function loop(now) {
  requestAnimationFrame(loop);
  if (state !== 'playing') {
    lastTime = now;
    return;
  }
  if (!lastTime) lastTime = now;

  dropCounter += now - lastTime;
  lastTime = now;

  var interval = currentDropInterval();
  while (dropCounter >= interval && state === 'playing') {
    dropCounter -= interval;
    stepDown();
    if (softDropping) updateStats();
  }
  draw();
}

/* ---------------- 입력 ---------------- */
document.addEventListener('keydown', function (e) {
  var key = e.key;

  if (key === 'p' || key === 'P') {
    if (state === 'playing' || state === 'paused') {
      e.preventDefault();
      togglePause();
      draw();
    }
    return;
  }

  /* 브라우저 기본 스크롤 방지 대상 키 */
  if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' '].indexOf(key) !== -1) {
    e.preventDefault();
  }

  if (state !== 'playing') return;

  switch (key) {
    case 'ArrowLeft':
      movePiece(-1);
      break;
    case 'ArrowRight':
      movePiece(1);
      break;
    case 'ArrowUp':
    case 'x':
    case 'X':
      rotatePiece(1);
      break;
    case 'z':
    case 'Z':
      rotatePiece(-1);
      break;
    case 'ArrowDown':
      if (!softDropping) {
        softDropping = true;
        dropCounter = Math.max(dropCounter, currentDropInterval());
      }
      break;
    case ' ':
      if (!e.repeat) hardDrop();
      break;
    default:
      return;
  }
  draw();
});

document.addEventListener('keyup', function (e) {
  if (e.key === 'ArrowDown') {
    softDropping = false;
    dropCounter = 0;
  }
});

/* 버튼 */
btnRestart.addEventListener('click', function () {
  resetGame();
  boardCanvas.focus();
});
btnOverlayRestart.addEventListener('click', function () {
  resetGame();
  boardCanvas.focus();
});
btnPause.addEventListener('click', function () {
  if (state === 'playing' || state === 'paused') togglePause();
  boardCanvas.focus();
});

/* 모바일 보조 버튼 */
document.querySelectorAll('.touch-controls button').forEach(function (btn) {
  btn.addEventListener('click', function () {
    if (state !== 'playing') return;
    var action = btn.getAttribute('data-action');
    if (action === 'left') movePiece(-1);
    else if (action === 'right') movePiece(1);
    else if (action === 'rotate') rotatePiece(1);
    else if (action === 'soft') {
      softDropping = true;
      stepDown();
      updateStats();
      softDropping = false;
    } else if (action === 'hard') hardDrop();
    draw();
  });
});

/* 보드 클릭 시 키보드 포커스 */
boardCanvas.setAttribute('tabindex', '0');
boardCanvas.addEventListener('click', function () {
  boardCanvas.focus();
});

/* ---------------- 시작 ---------------- */
resetGame();
requestAnimationFrame(loop);
boardCanvas.focus();
