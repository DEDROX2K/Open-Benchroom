// Draws the quick notes wall on the graphics card. Each card is a picture laid on a fine mesh, and every point of the mesh
// goes through the lens in notes-model.js, so the cards themselves curve. No library: WebGL2 is in the browser.
import { lensOf } from './notes-model.js';

const MESH = 14; // squares along each side of a card: enough that its edges read as curves
const VERT = `#version 300 es
in vec2 p;
uniform vec4 rect;
uniform vec2 half_;
uniform float R, a, b, k;
out vec2 uv;
out float shade, fade;
void main() {
  vec2 at = rect.xy + p * rect.zw;
  float r = length(at) / R, held = b > 0.0 ? min(r, 1.0 / sqrt(b)) : r;
  at *= (r > 0.0 ? held / r : 1.0) * a / (1.0 + b * held * held);
  uv = p;
  shade = 1.0 - k * 0.6 * clamp(r * r - 0.1, 0.0, 1.0);
  fade = b > 0.0 ? 1.0 - smoothstep(0.82 / sqrt(b), 1.0 / sqrt(b), r) : 1.0; // over the rim and out of sight
  gl_Position = vec4(at.x / half_.x, -at.y / half_.y, 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision mediump float;
in vec2 uv;
in float shade, fade;
uniform sampler2D card;
uniform vec3 back;
out vec4 colour;
void main() {
  vec4 c = texture(card, uv);
  colour = vec4(mix(back * c.a, c.rgb, shade), c.a) * fade; // further round the ball, closer to the wall's own colour
}`;

/** Returns { card(picture), drop(texture), draw(list, view) }, or null where there is no WebGL2. */
export function createGlobe(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const points = [], corners = [];
  for (let y = 0; y <= MESH; y++) for (let x = 0; x <= MESH; x++) points.push(x / MESH, y / MESH);
  for (let y = 0; y < MESH; y++) for (let x = 0; x < MESH; x++) {
    const i = y * (MESH + 1) + x;
    corners.push(i, i + 1, i + MESH + 1, i + 1, i + MESH + 2, i + MESH + 1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['rect', 'half_', 'R', 'a', 'b', 'k', 'back'].map(n => [n, gl.getUniformLocation(program, n)]));
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    card(picture) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D); // small cards stay readable instead of sparkling
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    },
    drop(t) { gl.deleteTexture(t); },
    /** list: [{ texture, x, y, w, h }]; view: { halfW, halfH, R, k, back: [r, g, b] in 0..1 }. */
    draw(list, { halfW, halfH, R, k, back }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const { a, b } = lensOf(k);
      gl.uniform2f(u.half_, halfW, halfH); gl.uniform1f(u.R, R); gl.uniform1f(u.a, a); gl.uniform1f(u.b, b); gl.uniform1f(u.k, k);
      gl.uniform3fv(u.back, back);
      for (const c of list) {
        gl.bindTexture(gl.TEXTURE_2D, c.texture);
        gl.uniform4f(u.rect, c.x, c.y, c.w, c.h);
        gl.drawElements(gl.TRIANGLES, corners.length, gl.UNSIGNED_SHORT, 0);
      }
    },
  };
}
