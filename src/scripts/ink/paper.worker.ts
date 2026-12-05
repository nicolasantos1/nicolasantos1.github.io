import fragment from "./paper.frag?raw";

import { travelTime } from "./travel-time";

self.onmessage = async ({
  data,
}: MessageEvent<{ width: number; height: number; x: number; y: number }>) => {
  const { width, height, x, y } = data;
  const scale = Math.min(
    1.25,
    1500 / Math.max(width, height),
    Math.sqrt(1_250_000 / (width * height)),
  );
  let gl: WebGLRenderingContext | null = null;
  try {
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
    );
    gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) {
      self.postMessage(null);
      return;
    }
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [
        gl.VERTEX_SHADER,
        "attribute vec2 pos; void main(){gl_Position=vec4(pos,0.,1.);}",
      ],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error("Ink program failed to link");
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const pos = gl.getAttribLocation(program, "pos");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(
      gl.getUniformLocation(program, "resolution"),
      canvas.width,
      canvas.height,
    );
    gl.uniform2f(gl.getUniformLocation(program, "paperSize"), width, height);
    const field = travelTime(width, height, x, y);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      field.cols,
      field.rows,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      field.pixels,
    );
    gl.uniform2f(gl.getUniformLocation(program, "source"), x, y);
    gl.uniform4f(
      gl.getUniformLocation(program, "grid"),
      field.cols,
      field.rows,
      field.sx + 0.5,
      field.sy + 0.5,
    );
    gl.uniform1f(gl.getUniformLocation(program, "cell"), field.cell);
    gl.disable(gl.DITHER);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const image = await canvas.convertToBlob();
    self.postMessage(gl.isContextLost() ? null : image);
  } catch {
    self.postMessage(null);
  } finally {
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
};
