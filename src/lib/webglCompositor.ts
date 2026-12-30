/**
 * Zero-dependency WebGL2 GPU color grading & 3D LUT compositor.
 *
 * Uses GLSL ES 3.00 with `sampler3D` (`TEXTURE_3D`) for real-time 60fps
 * hardware-accelerated Lift/Gamma/Gain, Exposure, Contrast, Saturation,
 * Temperature/Tint, and Adobe `.cube` 3D LUT compositing.
 *
 * Returns `null` cleanly when WebGL2 is unavailable (e.g. headless/jsdom)
 * so callers can fall back to 2D Canvas + `applyColorGradeCpu` without throwing.
 */

import {
  DEFAULT_COLOR_GRADE,
  normalizeColorGrade,
  type ColorGradeParams,
  type ParsedCubeLut,
} from './lutParser';

export type CompositorFrameSource =
  | HTMLVideoElement
  | HTMLCanvasElement
  | ImageBitmap
  | VideoFrame;

export interface WebGl2Compositor {
  readonly isWebGl2: true;
  setColorGrade: (grade: Partial<ColorGradeParams>) => void;
  setLut: (lut: ParsedCubeLut | null) => void;
  renderFrame: (source: CompositorFrameSource) => boolean;
  dispose: () => void;
}

const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

const vec2 POSITIONS[4] = vec2[4](
  vec2(-1.0, -1.0),
  vec2( 1.0, -1.0),
  vec2(-1.0,  1.0),
  vec2( 1.0,  1.0)
);

const vec2 UVS[4] = vec2[4](
  vec2(0.0, 1.0),
  vec2(1.0, 1.0),
  vec2(0.0, 0.0),
  vec2(1.0, 0.0)
);

out vec2 v_uv;

void main() {
  gl_Position = vec4(POSITIONS[gl_VertexID], 0.0, 1.0);
  v_uv = UVS[gl_VertexID];
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_frame;
uniform sampler3D u_lut;

uniform vec3 u_lift;
uniform vec3 u_gamma;
uniform vec3 u_gain;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_temperature;
uniform float u_tint;

uniform int u_hasLut;
uniform float u_lutIntensity;
uniform vec3 u_lutDomainMin;
uniform vec3 u_lutDomainMax;
uniform float u_lutSize;

void main() {
  vec4 texel = texture(u_frame, v_uv);
  vec3 c = texel.rgb * exp2(u_exposure);

  // White balance temperature & tint
  c.r += u_temperature * 0.1;
  c.b -= u_temperature * 0.1;
  c.g += u_tint * 0.1;

  // 3-way Lift / Gain / Gamma
  c = max(vec3(0.0), c * u_gain + u_lift);
  c = pow(c, vec3(1.0) / max(vec3(0.05), u_gamma));

  // Contrast around 0.5 mid-gray
  c = (c - 0.5) * u_contrast + 0.5;

  // Saturation around Rec.709 luma
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(mix(vec3(luma), c, u_saturation), 0.0, 1.0);

  // Optional hardware trilinear 3D LUT lookup
  if (u_hasLut == 1 && u_lutIntensity > 0.0) {
    vec3 norm = clamp((c - u_lutDomainMin) / max(vec3(1e-5), u_lutDomainMax - u_lutDomainMin), 0.0, 1.0);
    float scale = (u_lutSize - 1.0) / u_lutSize;
    float offset = 0.5 / u_lutSize;
    vec3 lutColor = texture(u_lut, norm * scale + offset).rgb;
    c = mix(c, clamp(lutColor, 0.0, 1.0), clamp(u_lutIntensity, 0.0, 1.0));
  }

  outColor = vec4(c, texel.a);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function getSourceDimensions(source: CompositorFrameSource): { width: number; height: number } {
  if ('videoWidth' in source && 'videoHeight' in source) {
    return {
      width: source.videoWidth || source.width || 0,
      height: source.videoHeight || source.height || 0,
    };
  }
  if ('displayWidth' in source && 'displayHeight' in source) {
    return {
      width: source.displayWidth || source.codedWidth || 0,
      height: source.displayHeight || source.codedHeight || 0,
    };
  }
  return {
    width: source.width || 0,
    height: source.height || 0,
  };
}

function packLutToRgba8(lut: ParsedCubeLut): Uint8Array {
  const totalVoxels = lut.size * lut.size * lut.size;
  const rgba = new Uint8Array(totalVoxels * 4);
  const src = lut.data;
  for (let i = 0; i < totalVoxels; i += 1) {
    const srcIdx = i * 3;
    const dstIdx = i * 4;
    rgba[dstIdx] = Math.round(Math.max(0, Math.min(1, src[srcIdx])) * 255);
    rgba[dstIdx + 1] = Math.round(Math.max(0, Math.min(1, src[srcIdx + 1])) * 255);
    rgba[dstIdx + 2] = Math.round(Math.max(0, Math.min(1, src[srcIdx + 2])) * 255);
    rgba[dstIdx + 3] = 255;
  }
  return rgba;
}

/**
 * Initializes a WebGL2 GPU compositor on the provided canvas.
 * Returns `null` cleanly if WebGL2 is unsupported or initialization fails.
 */
export function createWebGl2Compositor(canvas: HTMLCanvasElement): WebGl2Compositor | null {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return null;
  }

  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }

  if (!gl) {
    return null;
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  const vao = gl.createVertexArray();
  const frameTexture = gl.createTexture();
  const lutTexture = gl.createTexture();
  if (!vao || !frameTexture || !lutTexture) {
    if (vao) gl.deleteVertexArray(vao);
    if (frameTexture) gl.deleteTexture(frameTexture);
    if (lutTexture) gl.deleteTexture(lutTexture);
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  // Configure 2D frame texture
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, frameTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  // Configure 3D LUT texture with neutral 1x1x1 placeholder so sampler3D is always complete
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_3D, lutTexture);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage3D(
    gl.TEXTURE_3D,
    0,
    gl.RGBA8,
    1,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([255, 255, 255, 255]),
  );

  const uniforms = {
    frame: gl.getUniformLocation(program, 'u_frame'),
    lut: gl.getUniformLocation(program, 'u_lut'),
    lift: gl.getUniformLocation(program, 'u_lift'),
    gamma: gl.getUniformLocation(program, 'u_gamma'),
    gain: gl.getUniformLocation(program, 'u_gain'),
    exposure: gl.getUniformLocation(program, 'u_exposure'),
    contrast: gl.getUniformLocation(program, 'u_contrast'),
    saturation: gl.getUniformLocation(program, 'u_saturation'),
    temperature: gl.getUniformLocation(program, 'u_temperature'),
    tint: gl.getUniformLocation(program, 'u_tint'),
    hasLut: gl.getUniformLocation(program, 'u_hasLut'),
    lutIntensity: gl.getUniformLocation(program, 'u_lutIntensity'),
    lutDomainMin: gl.getUniformLocation(program, 'u_lutDomainMin'),
    lutDomainMax: gl.getUniformLocation(program, 'u_lutDomainMax'),
    lutSize: gl.getUniformLocation(program, 'u_lutSize'),
  };

  let grade: ColorGradeParams = normalizeColorGrade(DEFAULT_COLOR_GRADE);
  let activeLut: ParsedCubeLut | null = null;
  let disposed = false;

  const setColorGrade = (nextGrade: Partial<ColorGradeParams>) => {
    grade = normalizeColorGrade({ ...grade, ...nextGrade });
  };

  const setLut = (lut: ParsedCubeLut | null) => {
    if (disposed || !gl) return;
    activeLut = lut;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, lutTexture);
    if (!lut) {
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGBA8,
        1,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([255, 255, 255, 255]),
      );
      return;
    }
    const packed = packLutToRgba8(lut);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGBA8,
      lut.size,
      lut.size,
      lut.size,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      packed,
    );
  };

  const renderFrame = (source: CompositorFrameSource): boolean => {
    if (disposed || !gl || gl.isContextLost()) {
      return false;
    }
    const { width, height } = getSourceDimensions(source);
    if (width > 0 && height > 0 && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    if (canvas.width <= 0 || canvas.height <= 0) {
      return false;
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program);
    gl.bindVertexArray(vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, frameTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, lutTexture);

    gl.uniform1i(uniforms.frame, 0);
    gl.uniform1i(uniforms.lut, 1);
    gl.uniform3fv(uniforms.lift, grade.lift);
    gl.uniform3fv(uniforms.gamma, grade.gamma);
    gl.uniform3fv(uniforms.gain, grade.gain);
    gl.uniform1f(uniforms.exposure, grade.exposure);
    gl.uniform1f(uniforms.contrast, grade.contrast);
    gl.uniform1f(uniforms.saturation, grade.saturation);
    gl.uniform1f(uniforms.temperature, grade.temperature);
    gl.uniform1f(uniforms.tint, grade.tint);

    if (activeLut) {
      gl.uniform1i(uniforms.hasLut, 1);
      gl.uniform1f(uniforms.lutIntensity, grade.lutIntensity);
      gl.uniform3fv(uniforms.lutDomainMin, activeLut.domainMin);
      gl.uniform3fv(uniforms.lutDomainMax, activeLut.domainMax);
      gl.uniform1f(uniforms.lutSize, activeLut.size);
    } else {
      gl.uniform1i(uniforms.hasLut, 0);
      gl.uniform1f(uniforms.lutIntensity, 0);
      gl.uniform3f(uniforms.lutDomainMin, 0, 0, 0);
      gl.uniform3f(uniforms.lutDomainMax, 1, 1, 1);
      gl.uniform1f(uniforms.lutSize, 1);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    return true;
  };

  const dispose = () => {
    if (disposed || !gl) return;
    disposed = true;
    activeLut = null;
    gl.deleteTexture(frameTexture);
    gl.deleteTexture(lutTexture);
    gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
  };

  return {
    isWebGl2: true,
    setColorGrade,
    setLut,
    renderFrame,
    dispose,
  };
}
