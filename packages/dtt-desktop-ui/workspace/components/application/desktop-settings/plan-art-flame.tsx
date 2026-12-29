"use client";

import { useEffect, useRef, useState } from "react";
import { cx } from "@/utils/cx";

const VERT = /* glsl */ `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * LUOKUI Ai Prismatic Aurora & Crystalline Caustic Shader:
 * Layered translucent iridescent silk ribbons + luminous crystalline prism core +
 * soft floating light motes, reactive to pointer proximity and Dark/Light theme.
 */
const FRAG = /* glsl */ `
precision mediump float;
uniform float u_time;
uniform vec2 u_res;
uniform vec2 u_mouse;
uniform float u_mouseStr;
uniform float u_dark;
uniform vec3 u_accentA;
uniform vec3 u_accentB;
varying vec2 v_uv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.02 + vec2(13.7, 7.3);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = v_uv;
  float aspect = max(0.5, u_res.x / max(1.0, u_res.y));
  vec2 p = vec2((uv.x - 0.62) * aspect, uv.y - 0.5);
  vec2 mp = vec2((u_mouse.x - 0.62) * aspect, u_mouse.y - 0.5);

  float mDist = length(p - mp);
  float mouseGlow = u_mouseStr * smoothstep(0.52, 0.0, mDist);

  // Flowing domain-warped silk field
  float t = u_time * 0.34;
  vec2 warp = vec2(
    fbm(p * 2.1 + vec2(t, -t * 0.6)),
    fbm(p * 2.3 + vec2(-t * 0.5, t * 0.8) + 19.4)
  ) - 0.5;

  vec2 q = p + warp * (0.28 + 0.14 * mouseGlow);

  // Three harmonic iridescent ribbon crests
  float w1 = exp(-abs(q.y - 0.18 * sin(q.x * 3.1 + t * 1.4)) * 4.4);
  float w2 = exp(-abs(q.y + 0.12 - 0.22 * cos(q.x * 2.6 - t * 1.1)) * 3.8);
  float w3 = exp(-abs(length(q - vec2(0.02, -0.02)) - 0.36) * 5.2);

  // Crystalline central core aura (anchored right-center)
  float coreDist = length(p * vec2(0.95, 1.05));
  float coreHalo = smoothstep(0.66, 0.06, coreDist);
  float coreInner = smoothstep(0.28, 0.0, length(p - vec2(0.0, 0.02) + warp * 0.08));

  // Hue-shifted Deep Teal -> Electric Cyan -> Soft Iris palette
  vec3 tealDeep = u_accentA;
  vec3 cyanBright = u_accentB;
  vec3 mintSpec = vec3(0.49, 0.97, 0.89);
  vec3 irisGlow = vec3(0.50, 0.44, 0.92);

  vec3 ribbonCol = mix(tealDeep, cyanBright, smoothstep(0.1, 0.85, w1));
  ribbonCol = mix(ribbonCol, irisGlow, w2 * 0.52);
  ribbonCol = mix(ribbonCol, mintSpec, clamp(coreInner * 0.72 + w3 * 0.45 + mouseGlow * 0.38, 0.0, 1.0));

  // Subtle floating luminous micro-motes
  float moteLum = 0.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 sp = uv * (11.0 + fi * 6.0) + vec2(-u_time * (0.14 + fi * 0.08), -u_time * (0.22 + fi * 0.12));
    vec2 cell = floor(sp);
    float seed = hash(cell + fi * 23.1);
    if (seed > 0.78) {
      vec2 center = 0.25 + 0.5 * vec2(hash(cell + 4.1), hash(cell + 9.2));
      center.x += sin(u_time * (0.9 + seed) + seed * 12.0) * 0.08;
      float d = length(fract(sp) - center);
      float dotMask = smoothstep(0.14, 0.02, d);
      float pulse = 0.45 + 0.55 * sin(u_time * (1.8 + seed * 2.0) + seed * 18.0);
      moteLum += dotMask * pulse * coreHalo * 0.65;
    }
  }

  float energy = clamp(coreHalo * 0.46 + w1 * 0.44 + w2 * 0.36 + w3 * 0.28 + mouseGlow * 0.34, 0.0, 1.0);
  float alpha = mix(energy * 0.72, energy * 0.88, u_dark);
  alpha = clamp(alpha + moteLum * 0.55, 0.0, 0.94);

  // Crisp edge softness so the stage dissolves cleanly on top/bottom/left
  float edgeFade = smoothstep(0.0, 0.32, uv.x) * smoothstep(0.0, 0.18, uv.y) * smoothstep(1.0, 0.82, uv.y);
  alpha *= edgeFade;

  vec3 finalCol = mix(ribbonCol, mintSpec, clamp(moteLum, 0.0, 0.85));
  gl_FragColor = vec4(finalCol, alpha);
}
`;

function parseCssColorRgb(raw: string, fallback: [number, number, number]): [number, number, number] {
  const value = raw.trim();
  if (value.startsWith("#") && (value.length === 7 || value.length === 4)) {
    const hex =
      value.length === 4
        ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`
        : value;
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  }
  const rgbMatch = value.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (rgbMatch) {
    return [
      Number(rgbMatch[1]) / 255,
      Number(rgbMatch[2]) / 255,
      Number(rgbMatch[3]) / 255,
    ];
  }
  return fallback;
}

/**
 * Interactive Deep-Teal Prismatic Aurora & Crystalline Orbital Core for the Settings plan card.
 * Keeps `PlanArtFlame` export name and `{ src, className }` signature for full compatibility.
 */
export function PlanArtFlame({ src, className }: { src?: string; className?: string }) {
  void src;
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false });
    if (!gl) {
      setFailed(true);
      return;
    }

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vertShader = compile(gl.VERTEX_SHADER, VERT);
    const fragShader = compile(gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    if (!vertShader || !fragShader || !program) {
      setFailed(true);
      return;
    }
    gl.attachShader(program, vertShader);
    gl.attachShader(program, fragShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFailed(true);
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(program, "u_time");
    const uRes = gl.getUniformLocation(program, "u_res");
    const uMouse = gl.getUniformLocation(program, "u_mouse");
    const uMouseStr = gl.getUniformLocation(program, "u_mouseStr");
    const uDark = gl.getUniformLocation(program, "u_dark");
    const uAccentA = gl.getUniformLocation(program, "u_accentA");
    const uAccentB = gl.getUniformLocation(program, "u_accentB");

    const themeUniforms = {
      dark: 0,
      accentA: [0.078, 0.518, 0.561] as [number, number, number],
      accentB: [0.157, 0.71, 0.722] as [number, number, number],
    };

    const syncThemeTokens = () => {
      const root = document.documentElement;
      const styles = getComputedStyle(root);
      themeUniforms.dark = root.classList.contains("dark") ? 1 : 0;
      themeUniforms.accentA = parseCssColorRgb(
        styles.getPropertyValue("--color-accent-500"),
        [0.078, 0.518, 0.561],
      );
      themeUniforms.accentB = parseCssColorRgb(
        styles.getPropertyValue("--color-accent-400"),
        [0.157, 0.71, 0.722],
      );
    };
    syncThemeTokens();

    const syncSize = () => {
      const rect = host.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    syncSize();

    const ro = new ResizeObserver(syncSize);
    ro.observe(host);

    const mo = new MutationObserver(syncThemeTokens);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });

    const target = { x: 0.65, y: 0.5, str: 0 };
    const eased = { x: 0.65, y: 0.5, str: 0 };
    const onPointerMove = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const x = (event.clientX - rect.left) / rect.width;
      const y = 1 - (event.clientY - rect.top) / rect.height;
      const inside = x > -0.25 && x < 1.15 && y > -0.15 && y < 1.15;
      if (inside) {
        target.x = x;
        target.y = y;
      }
      target.str = inside ? 1 : 0;
    };
    window.addEventListener("pointermove", onPointerMove);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    const start = performance.now();

    const renderFrame = (now: number) => {
      const elapsed = reducedMotion.matches ? 1.8 : (now - start) / 1000;
      eased.x += (target.x - eased.x) * 0.1;
      eased.y += (target.y - eased.y) * 0.1;
      eased.str += (target.str - eased.str) * 0.08;

      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uMouse, eased.x, eased.y);
      gl.uniform1f(uMouseStr, eased.str);
      gl.uniform1f(uDark, themeUniforms.dark);
      gl.uniform3fv(uAccentA, themeUniforms.accentA);
      gl.uniform3fv(uAccentB, themeUniforms.accentB);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (!reducedMotion.matches) {
        raf = requestAnimationFrame(renderFrame);
      }
    };
    raf = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  return (
    <div ref={hostRef} aria-hidden className={cx("relative overflow-hidden", className)}>
      {failed ? (
        <div className="absolute inset-0">
          <span className="absolute -end-6 top-1/2 size-48 -translate-y-1/2 rounded-full bg-accent-400/35 blur-2xl" />
          <span className="absolute end-12 -top-4 size-36 rounded-full bg-accent-300/35 blur-xl" />
          <span className="absolute end-10 -bottom-6 size-40 rounded-full bg-indigo-400/25 blur-2xl" />
        </div>
      ) : (
        <canvas ref={canvasRef} className="size-full" />
      )}

      {/* Architectural orbital rings + crystalline LUOKUI triad mark */}
      <svg
        viewBox="0 0 280 180"
        fill="none"
        className="pointer-events-none absolute inset-0 size-full text-accent-600/35 dark:text-accent-300/35"
      >
        <defs>
          <radialGradient id="lk-plan-orb" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--color-accent-300)" stopOpacity="0.45" />
            <stop offset="65%" stopColor="var(--color-accent-500)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--color-accent-500)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="188" cy="90" r="76" stroke="currentColor" strokeWidth="1" strokeDasharray="4 5" opacity="0.45" />
        <ellipse cx="188" cy="90" rx="94" ry="44" transform="rotate(-18 188 90)" stroke="currentColor" strokeWidth="1" opacity="0.55" />
        <ellipse cx="188" cy="90" rx="64" ry="30" transform="rotate(24 188 90)" stroke="currentColor" strokeWidth="1" opacity="0.5" />
        <circle cx="188" cy="90" r="34" fill="url(#lk-plan-orb)" />
        {/* Delicate 3-petal crystalline prism echoing LUOKUI Ai mark */}
        <g transform="translate(188 90)" className="text-accent-600/65 dark:text-accent-200/75">
          <path
            d="M0 -18C7 -18 12 -11 9 -3C6 3 0 5 -4 1C-9 -4 -7 -18 0 -18Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path
            d="M0 -18C7 -18 12 -11 9 -3C6 3 0 5 -4 1C-9 -4 -7 -18 0 -18Z"
            transform="rotate(120)"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path
            d="M0 -18C7 -18 12 -11 9 -3C6 3 0 5 -4 1C-9 -4 -7 -18 0 -18Z"
            transform="rotate(240)"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <circle cx="0" cy="0" r="3.2" fill="var(--color-accent-400)" />
        </g>
        <circle cx="118" cy="52" r="2.2" fill="var(--color-accent-400)" opacity="0.7" />
        <circle cx="244" cy="48" r="2.6" fill="var(--color-accent-300)" opacity="0.8" />
        <circle cx="232" cy="136" r="2" fill="var(--color-accent-500)" opacity="0.65" />
      </svg>
    </div>
  );
}
