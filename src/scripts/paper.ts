/**
 * Real paper, no library: every loose sheet is a small cloth simulation
 * (position-based dynamics) drawn with WebGL2 on one fixed, click-through
 * canvas. The canvas only exists while at least one sheet is moving.
 *
 *  - The sheet starts in the exact pose of the photographed block (curled
 *    corner included) and is textured with that photo, so the hand-over from
 *    the still page to the simulation cannot be seen.
 *  - The top row is glued to the binding. Each glued point has a breaking
 *    strain; the neighbours of a broken one break sooner, so the tear runs
 *    along the top edge from the side that is being pulled.
 *  - After the tear the sheet falls with drag along its own normal, which is
 *    what makes real paper sail from side to side.
 */

/** The photographed block, in its own pixels (see src/assets/paper/block.png). */
export const BLOCK = { width: 776, height: 1172 } as const;
const SHEET = { left: 4, right: 767, top: 121, bottom: 1163 } as const;
/** The curled corner of the photo as a cylinder: direction, start line, radius. */
const CURL = { nx: 0.8, ny: 0.6, start: 1003, radius: 250 } as const;

const COLUMNS = 14;
const ROWS = 19;
const POINTS = (COLUMNS + 1) * (ROWS + 1);
const ITERATIONS = 14;
const STEP = 1 / 120;
const GRAVITY = 1900;
const SAIL_DRAG = 6.5;
const AIR_DRAG = 0.55;
const BREAK_STRAIN = 0.045;
/** Pause between two breaking points: the tear needs about a quarter second. */
const BREAK_PAUSE = 0.015;
const NEIGHBOUR_WEAKNESS = 0.3;
/** Pulled this far (share of the sheet's height) in any direction, the glue gives way. */
const PEEL_REACH = 0.3;
const SETTLE_SECONDS = 0.55;
const MAX_SPEED = 5200;
/** A thrown sheet slows down to what a hand can really throw. */
const THROW_SPEED = 1500;
const SHADOW_SCALE = 4;

export interface SheetSource {
  /** Page position and size of the block on screen, in CSS pixels. */
  left: number;
  top: number;
  width: number;
  /** The photo with today's print on it. */
  texture: HTMLCanvasElement;
  /** Colour of the light on the paper (white by day, amber by lamp). */
  tint: readonly [number, number, number];
  /** True when left/top are measured from the window, not from the page (sticky scenes). */
  pinned: boolean;
}

export interface SheetEvents {
  onBreak?: (speed: number) => void;
  onDetached?: () => void;
  onSettled?: () => void;
  onGone?: () => void;
}

interface Link { a: number; b: number; rest: number; stiffness: number }

const indexOf = (column: number, row: number): number => row * (COLUMNS + 1) + column;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export class Sheet {
  readonly position = new Float32Array(POINTS * 3);
  readonly normal = new Float32Array(POINTS * 3);
  readonly restNormal = new Float32Array(POINTS * 3);
  readonly uv = new Float32Array(POINTS * 2);
  /** 1 where the top edge has already torn, so the ragged edge only shows there. */
  readonly torn = new Float32Array(POINTS);
  texture: WebGLTexture | null = null;
  gone = false;
  detached = false;

  private readonly previous = new Float32Array(POINTS * 3);
  private readonly rest = new Float32Array(POINTS * 3);
  private readonly links: Link[] = [];
  private readonly glued = new Uint8Array(COLUMNS + 1).fill(1);
  private readonly scale: number;
  private grabbed = -1;
  private target = { x: 0, y: 0, z: 0 };
  private grabStart = { x: 0, y: 0 };
  private reach = 0;
  private settling = 0;
  private unzip = 0;
  private lastBreak = 0;
  private wind = 0;
  private age = 0;

  constructor(readonly source: SheetSource, private readonly events: SheetEvents, private readonly weak = false) {
    this.scale = source.width / BLOCK.width;
    this.layOut();
    this.connect();
    this.computeNormals();
    this.restNormal.set(this.normal);
    this.wind = (Math.random() - 0.5) * 260;
  }

  private layOut(): void {
    const { left, top } = this.source;
    for (let row = 0; row <= ROWS; row++) {
      for (let column = 0; column <= COLUMNS; column++) {
        const i = indexOf(column, row);
        const x = SHEET.left + ((SHEET.right - SHEET.left) * column) / COLUMNS;
        const y = SHEET.top + ((SHEET.bottom - SHEET.top) * row) / ROWS;
        const past = Math.max(0, x * CURL.nx + y * CURL.ny - CURL.start);
        const bent = CURL.radius * Math.sin(past / CURL.radius);
        const lift = CURL.radius * (1 - Math.cos(past / CURL.radius));
        const px = x + (bent - past) * CURL.nx;
        const py = y + (bent - past) * CURL.ny;
        this.uv.set([px / BLOCK.width, py / BLOCK.height], i * 2);
        this.position.set([left + px * this.scale, top + py * this.scale, lift * this.scale], i * 3);
      }
    }
    this.previous.set(this.position);
    this.rest.set(this.position);
  }

  private connect(): void {
    const width = ((SHEET.right - SHEET.left) / COLUMNS) * this.scale;
    const height = ((SHEET.bottom - SHEET.top) / ROWS) * this.scale;
    const link = (column: number, row: number, dc: number, dr: number, stiffness: number): void => {
      const c = column + dc;
      const r = row + dr;
      if (c < 0 || c > COLUMNS || r > ROWS) return;
      this.links.push({ a: indexOf(column, row), b: indexOf(c, r), rest: Math.hypot(dc * width, dr * height), stiffness });
    };
    for (let row = 0; row <= ROWS; row++) {
      for (let column = 0; column <= COLUMNS; column++) {
        link(column, row, 1, 0, 1);
        link(column, row, 0, 1, 1);
        link(column, row, 1, 1, 0.8);
        link(column, row, -1, 1, 0.8);
        // Paper resists bending: points further apart want to stay apart.
        link(column, row, 3, 0, 0.16);
        link(column, row, 0, 3, 0.16);
      }
    }
  }

  /** Takes hold of the point under the finger. Coordinates are page pixels. */
  grab(x: number, y: number): void {
    let best = Infinity;
    for (let i = 0; i < POINTS; i++) {
      const d = (this.position[i * 3] - x) ** 2 + (this.position[i * 3 + 1] - y) ** 2;
      if (d < best) { best = d; this.grabbed = i; }
    }
    this.grabStart = { x, y };
    this.settling = 0;
    this.pull(x, y);
  }

  pull(x: number, y: number): void {
    if (this.grabbed < 0) return;
    const distance = Math.hypot(x - this.grabStart.x, y - this.grabStart.y);
    this.reach = distance / ((SHEET.bottom - SHEET.top) * this.scale);
    const restLift = this.rest[this.grabbed * 3 + 2];
    this.target = { x, y, z: restLift + Math.min(190 * this.scale + 60, distance * 0.55) };
  }

  release(): void {
    this.grabbed = -1;
    if (this.detached) return;
    if (!this.isWhole) this.unzip = 0.001;
    else this.settling = SETTLE_SECONDS;
  }

  /** Back on the block at once, for a page that starts to move under it. */
  layDown(): void {
    if (!this.isWhole || this.gone) return;
    this.gone = true;
    this.events.onSettled?.();
  }

  get isHeld(): boolean { return this.grabbed >= 0; }
  /** Nothing has torn yet, so another hand can still take over. */
  get isWhole(): boolean { return !this.glued.includes(0); }

  step(viewBottom: number): void {
    this.age += STEP;
    this.integrate();
    for (let n = 0; n < ITERATIONS; n++) this.solve();
    if (!this.detached) this.tear();
    if (this.settling > 0) this.settle();
    if (this.detached && !this.isHeld) this.checkGone(viewBottom);
  }

  private integrate(): void {
    this.computeNormals();
    const p = this.position;
    const q = this.previous;
    const n = this.normal;
    const gust = this.detached ? Math.sin(this.age * 2.3) * this.wind : 0;
    const limit = (this.detached && !this.isHeld ? THROW_SPEED : MAX_SPEED) * STEP;
    for (let i = 0; i < POINTS; i++) {
      const o = i * 3;
      if (this.isFixed(i)) { q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; continue; }
      let vx = p[o] - q[o];
      let vy = p[o + 1] - q[o + 1];
      let vz = p[o + 2] - q[o + 2];
      const along = ((vx - gust * STEP) * n[o] + vy * n[o + 1] + vz * n[o + 2]) * Math.min(1, SAIL_DRAG * STEP);
      const keep = 1 - AIR_DRAG * STEP * (this.detached ? 1 : 6);
      vx = clamp((vx - along * n[o]) * keep, -limit, limit);
      vy = clamp((vy - along * n[o + 1]) * keep + GRAVITY * STEP * STEP, -limit, limit);
      vz = clamp((vz - along * n[o + 2]) * keep, -limit, limit);
      q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2];
      p[o] += vx;
      p[o + 1] += vy;
      p[o + 2] = Math.max(0, p[o + 2] + vz);
    }
  }

  private isFixed(i: number): boolean {
    return i === this.grabbed || (i <= COLUMNS && this.glued[i] === 1);
  }

  private solve(): void {
    const p = this.position;
    if (this.grabbed >= 0) {
      const o = this.grabbed * 3;
      p[o] += (this.target.x - p[o]) * 0.12;
      p[o + 1] += (this.target.y - p[o + 1]) * 0.12;
      p[o + 2] += (this.target.z - p[o + 2]) * 0.12;
    }
    for (const { a, b, rest, stiffness } of this.links) {
      const i = a * 3;
      const j = b * 3;
      const dx = p[j] - p[i];
      const dy = p[j + 1] - p[i + 1];
      const dz = p[j + 2] - p[i + 2];
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const wa = this.isFixed(a) ? 0 : 1;
      const wb = this.isFixed(b) ? 0 : 1;
      if (wa + wb === 0) continue;
      const push = (stiffness * (length - rest)) / length / (wa + wb);
      p[i] += dx * push * wa; p[i + 1] += dy * push * wa; p[i + 2] = Math.max(0, p[i + 2] + dz * push * wa);
      p[j] -= dx * push * wb; p[j + 1] -= dy * push * wb; p[j + 2] = Math.max(0, p[j + 2] - dz * push * wb);
    }
  }

  /** Breaks at most one glued point per step, so the tear visibly runs. */
  private tear(): void {
    let weakest = -1;
    let worst = 1;
    for (let column = 0; column <= COLUMNS; column++) {
      if (!this.glued[column]) continue;
      const opened = this.glued[column - 1] === 0 || this.glued[column + 1] === 0;
      const limit = BREAK_STRAIN * (this.weak ? 0.5 : 1) * (opened ? NEIGHBOUR_WEAKNESS : 1);
      const load = this.strainAt(column) / limit + (opened && this.unzip > 0 ? this.unzip * 40 : 0);
      if (load > worst) { worst = load; weakest = column; }
    }
    if (this.unzip > 0) this.unzip += STEP;
    if (this.isHeld && this.isWhole && this.reach > PEEL_REACH) {
      this.unzip = STEP;
      weakest = this.grabbed % (COLUMNS + 1) > COLUMNS / 2 ? COLUMNS : 0;
    }
    if (weakest < 0 || this.age - this.lastBreak < BREAK_PAUSE) return;
    this.lastBreak = this.age;
    this.glued[weakest] = 0;
    for (let row = 0; row <= ROWS; row++) this.torn[indexOf(weakest, row)] = 1;
    this.events.onBreak?.(clamp(worst / 4, 0.25, 1));
    if (!this.glued.includes(1)) {
      this.detached = true;
      this.events.onDetached?.();
    }
  }

  private strainAt(column: number): number {
    const p = this.position;
    const top = indexOf(column, 0) * 3;
    const below = indexOf(column, 1) * 3;
    const rest = ((SHEET.bottom - SHEET.top) / ROWS) * this.scale;
    return Math.hypot(p[below] - p[top], p[below + 1] - p[top + 1], p[below + 2] - p[top + 2]) / rest - 1;
  }

  /** Let go before anything tore: the sheet lies back to where it was. */
  private settle(): void {
    this.settling -= STEP;
    const pull = clamp(1 - this.settling / SETTLE_SECONDS, 0.02, 1) * 0.16;
    for (let i = 0; i < this.position.length; i++) {
      this.position[i] += (this.rest[i] - this.position[i]) * pull;
      this.previous[i] += (this.position[i] - this.previous[i]) * 0.2;
    }
    if (this.settling <= 0) { this.gone = true; this.events.onSettled?.(); }
  }

  private checkGone(viewBottom: number): void {
    let highest = Infinity;
    for (let i = 1; i < this.position.length; i += 3) highest = Math.min(highest, this.position[i]);
    if (highest > viewBottom + 40 || this.age > 14) { this.gone = true; this.events.onGone?.(); }
  }

  computeNormals(): void {
    const p = this.position;
    for (let row = 0; row <= ROWS; row++) {
      for (let column = 0; column <= COLUMNS; column++) {
        const l = indexOf(Math.max(0, column - 1), row) * 3;
        const r = indexOf(Math.min(COLUMNS, column + 1), row) * 3;
        const u = indexOf(column, Math.max(0, row - 1)) * 3;
        const d = indexOf(column, Math.min(ROWS, row + 1)) * 3;
        const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2];
        const bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const length = Math.hypot(nx, ny, nz) || 1;
        this.normal.set([nx / length, ny / length, nz / length], indexOf(column, row) * 3);
      }
    }
  }
}

const VERTEX = `#version 300 es
in vec3 position; in vec2 uv; in vec3 normal; in vec3 restNormal; in float torn;
uniform vec4 view; uniform vec2 slant;
out vec2 vUv; out vec3 vNormal; out vec3 vRest; out float vLift; out float vTorn;
void main() {
  vTorn = torn; vUv = uv; vNormal = normal; vRest = restNormal; vLift = position.z;
  vec2 at = (position.xy + slant * position.z - view.xy) / view.zw;
  gl_Position = vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, -position.z / 4000.0, 1.0);
}`;

const PAPER = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vNormal; in vec3 vRest; in float vLift; in float vTorn;
uniform sampler2D print; uniform vec3 tint; uniform float tearLine; uniform float seed;
out vec4 color;
float hash(float n) { return fract(sin(n * 127.1 + seed) * 43758.5453); }
float noise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
float light(vec3 n) { return 0.62 + 0.5 * max(0.0, dot(n, normalize(vec3(-0.5, -0.42, 0.76)))); }
void main() {
  // Torn top edge: long waves, short teeth, and single fibres sticking out.
  float edge = tearLine + 0.011 * noise(vUv.x * 9.0) + 0.006 * noise(vUv.x * 46.0) + 0.0022 * noise(vUv.x * 310.0);
  float below = vUv.y - edge;
  float fibre = step(0.86, hash(floor(vUv.x * 900.0))) * 0.004;
  float open = smoothstep(0.35, 0.75, vTorn);
  if (open > 0.5 && below < -fibre) discard;
  vec3 n = normalize(vNormal);
  vec4 face = texture(print, vUv);
  if (gl_FrontFacing) {
    float relit = light(n) / light(normalize(vRest));
    color = vec4(face.rgb * mix(1.0, relit, 0.9), 1.0);
  } else {
    float through = dot(face.rgb, vec3(0.333));
    color = vec4(vec3(0.965, 0.945, 0.905) * (0.95 + 0.05 * smoothstep(0.2, 0.8, through)) * mix(1.0, light(-n), 0.5), 1.0);
  }
  color.rgb = mix(vec3(0.985, 0.975, 0.955), color.rgb, max(1.0 - open, smoothstep(0.0, 0.004, below)));
  color.rgb *= tint;
}`;

const SHADOW = `#version 300 es
precision mediump float;
in vec2 vUv; in vec3 vNormal; in vec3 vRest; in float vLift;
out vec4 color;
void main() { color = vec4(smoothstep(2.0, 60.0, vLift)); }`;

const QUAD = `#version 300 es
out vec2 at;
void main() { at = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;

const BLUR = `#version 300 es
precision highp float;
in vec2 at; uniform sampler2D cover; uniform vec2 texel; uniform float strength; out vec4 color;
void main() {
  float sum = 0.0;
  for (int i = 0; i < 20; i++) {
    float a = float(i) * 2.39996; float r = sqrt(float(i) + 0.5) * 1.5;
    sum += texture(cover, at + vec2(cos(a), sin(a)) * r * texel).r;
  }
  color = vec4(0.05, 0.03, 0.06, 1.0) * (sum / 20.0) * strength;
}`;

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) throw new Error('WebGL shader could not be created');
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  ['position', 'uv', 'normal', 'restNormal', 'torn'].forEach((name, i) => gl.bindAttribLocation(program, i, name));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'WebGL link failed');
  return program;
}

/** One canvas for every loose sheet on the page. */
export class PaperStage {
  readonly canvas = document.createElement('canvas');
  readonly sheets: Sheet[] = [];
  /** Longest frame seen while sheets were moving, for the weak-device check. */
  slowFrames = 0;

  private readonly gl: WebGL2RenderingContext;
  private readonly paper: WebGLProgram;
  private readonly shadow: WebGLProgram;
  private readonly blur: WebGLProgram;
  private readonly buffers: WebGLBuffer[];
  private readonly vertexArray: WebGLVertexArrayObject;
  private readonly emptyArray: WebGLVertexArrayObject;
  private readonly cover: WebGLTexture;
  private readonly coverBuffer: WebGLFramebuffer;
  private readonly indexCount: number;
  private frame = 0;
  private last = 0;
  private debt = 0;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.paper = compile(gl, VERTEX, PAPER);
    this.shadow = compile(gl, VERTEX, SHADOW);
    this.blur = compile(gl, QUAD, BLUR);
    this.canvas.className = 'paper-stage';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.vertexArray = gl.createVertexArray();
    this.emptyArray = gl.createVertexArray();
    gl.bindVertexArray(this.vertexArray);
    this.buffers = [3, 2, 3, 3, 1].map((size, slot) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0);
      return buffer;
    });
    const triangles: number[] = [];
    for (let row = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const a = indexOf(column, row), b = indexOf(column + 1, row), c = indexOf(column, row + 1), d = indexOf(column + 1, row + 1);
        triangles.push(a, c, b, b, c, d);
      }
    }
    this.indexCount = triangles.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
    this.cover = gl.createTexture();
    this.coverBuffer = gl.createFramebuffer();
  }

  /** `host` decides what the sheets fall in front of: the page, or one scene of it. */
  add(sheet: Sheet, host: HTMLElement): void {
    const gl = this.gl;
    sheet.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet.source.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.sheets.push(sheet);
    if (this.canvas.parentElement !== host) host.append(this.canvas);
    this.canvas.hidden = false;
    if (!this.frame) {
      this.last = performance.now();
      this.debt = 0;
      this.render();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number): void => {
    const elapsed = now - this.last;
    if (elapsed > 34) this.slowFrames++;
    this.debt += Math.min(0.05, elapsed / 1000);
    this.last = now;
    while (this.debt >= STEP) {
      for (const sheet of this.sheets) if (!sheet.gone) sheet.step(window.innerHeight + (sheet.source.pinned ? 0 : window.scrollY));
      this.debt -= STEP;
    }
    for (let i = this.sheets.length - 1; i >= 0; i--) {
      // Scrolled away: a sheet must not fall through the whole page to catch up.
      const isLeftBehind = this.sheets[i].detached && !this.sheets[i].source.pinned && this.sheets[i].position[1] < window.scrollY - window.innerHeight / 2;
      if (isLeftBehind) this.sheets[i].gone = true;
      if (!this.sheets[i].gone) continue;
      this.gl.deleteTexture(this.sheets[i].texture);
      this.sheets.splice(i, 1);
    }
    this.render();
    if (this.sheets.length) this.frame = requestAnimationFrame(this.tick);
    else { this.frame = 0; this.canvas.hidden = true; }
  };

  private resize(): void {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(this.canvas.clientWidth * ratio);
    const height = Math.round(this.canvas.clientHeight * ratio);
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.cover);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, Math.ceil(width / SHADOW_SCALE), Math.ceil(height / SHADOW_SCALE), 0, gl.RED, gl.UNSIGNED_BYTE, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.coverBuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.cover, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private render(): void {
    this.resize();
    const gl = this.gl;
    const { width, height } = this.canvas;
    const coverWidth = Math.ceil(width / SHADOW_SCALE);
    const coverHeight = Math.ceil(height / SHADOW_SCALE);
    gl.clearColor(0, 0, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);

    for (const sheet of this.sheets) {
      const { pinned } = sheet.source;
      const view = [pinned ? 0 : window.scrollX, pinned ? 0 : window.scrollY, this.canvas.clientWidth, this.canvas.clientHeight] as const;
      sheet.computeNormals();
      gl.bindVertexArray(this.vertexArray);
      [sheet.position, sheet.uv, sheet.normal, sheet.restNormal, sheet.torn].forEach((data, slot) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[slot]);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
      });

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.coverBuffer);
      gl.viewport(0, 0, coverWidth, coverHeight);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.blendEquation(gl.MAX);
      gl.useProgram(this.shadow);
      gl.uniform4f(gl.getUniformLocation(this.shadow, 'view'), ...view);
      gl.uniform2f(gl.getUniformLocation(this.shadow, 'slant'), 0.34, 0.4);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.emptyArray);
      gl.useProgram(this.blur);
      gl.bindTexture(gl.TEXTURE_2D, this.cover);
      gl.uniform2f(gl.getUniformLocation(this.blur, 'texel'), 1 / coverWidth, 1 / coverHeight);
      gl.uniform1f(gl.getUniformLocation(this.blur, 'strength'), 0.36);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindVertexArray(this.vertexArray);
      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.paper);
      gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
      gl.uniform4f(gl.getUniformLocation(this.paper, 'view'), ...view);
      gl.uniform2f(gl.getUniformLocation(this.paper, 'slant'), 0, 0);
      gl.uniform3f(gl.getUniformLocation(this.paper, 'tint'), ...sheet.source.tint);
      gl.uniform1f(gl.getUniformLocation(this.paper, 'tearLine'), SHEET.top / BLOCK.height);
      gl.uniform1f(gl.getUniformLocation(this.paper, 'seed'), sheet.source.left % 7);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    }
  }
}
