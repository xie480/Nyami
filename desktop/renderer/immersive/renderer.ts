import {fullscreenVertex, particleFragment, particleVertex, surfaceFragment} from './material';
import {FRAME, SCENES, type Scene} from './scenes';
import type {GrooveMotion} from './motion';

const PARTICLES = {galaxy: 4600, eclipse: 1250, aurora: 520};
const MAX_WIDTH = 2048;

/** 编译并连接一组材质，失败时抛出包含 GPU 编译信息的错误。 */
function link(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader);
      gl.deleteProgram(program);
      throw new Error('唱片材质编译失败 ' + message);
    }
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error('唱片材质链接失败 ' + message);
  }
  return program;
}

/** 为一层材质缓存 uniform 地址和静态投影，避免逐帧查询驱动。 */
function layer(gl: WebGL2RenderingContext, program: WebGLProgram, scene: Scene) {
  const tilt = scene.tilt * Math.PI / 180;
  gl.useProgram(program);
  gl.uniform4f(gl.getUniformLocation(program, 'disc'), scene.x, scene.y, scene.radius, scene.depth);
  gl.uniform2f(gl.getUniformLocation(program, 'axis'), Math.cos(tilt), Math.sin(tilt));
  gl.uniform1i(gl.getUniformLocation(program, 'theme'), SCENES.indexOf(scene));
  const time = gl.getUniformLocation(program, 'time');
  const energy = gl.getUniformLocation(program, 'energy');
  const angle = gl.getUniformLocation(program, 'angle');
  const scale = gl.getUniformLocation(program, 'scale');
  return {
    program,
    /** 上传当前帧相位和音频包络，两个绘制阶段使用同一时钟。 */
    bind(motion: GrooveMotion) {
      gl.useProgram(program);
      gl.uniform1f(time, motion.time);
      gl.uniform1f(angle, motion.angle);
      gl.uniform1f(scale, gl.drawingBufferWidth / FRAME.width);
      const {bass, mid, high} = motion.energy;
      gl.uniform4f(energy, bass, mid, high, motion.pulse);
    },
  };
}

/** 将已解码的场景纹理上传一次，返回当前画布的重绘、尺寸更新与释放操作。 */
export function createRenderer(gl: WebGL2RenderingContext, scene: Scene, image: HTMLImageElement) {
  const stage = layer(gl, link(gl, fullscreenVertex, surfaceFragment), scene);
  const sparks = layer(gl, link(gl, particleVertex, particleFragment), scene);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  return {
    /** 按显示宽度限制高分屏填充成本，保持唱片和背景同样的宽高比。 */
    resize(width: number) {
      gl.canvas.width = Math.min(MAX_WIDTH, Math.round(width * devicePixelRatio));
      gl.canvas.height = Math.round(gl.canvas.width * FRAME.height / FRAME.width);
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    },
    /** 先绘制不透明材质，再叠加独立发光的粒子。 */
    draw(motion: GrooveMotion) {
      gl.disable(gl.BLEND);
      stage.bind(motion);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
      sparks.bind(motion);
      gl.drawArrays(gl.POINTS, 0, PARTICLES[scene.id]);
    },
    /** 主题切换或离开页面时释放显存。 */
    dispose() {
      gl.useProgram(null);
      gl.deleteTexture(texture);
      gl.deleteProgram(stage.program);
      gl.deleteProgram(sparks.program);
    },
  };
}
