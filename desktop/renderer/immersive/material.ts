/** 全屏三角形的顶点来自 WebGL 内置编号，避免维护静态顶点缓冲。 */
export const fullscreenVertex = `#version 300 es
out vec2 uv;
// 将裁剪空间转换为左上角为原点的场景坐标。
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

/** 舞台片元着色器。先计算环境光，再将唱片平面与各自的前景合成。 */
export const surfaceFragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D plate;
uniform vec4 disc;
uniform vec2 axis;
uniform vec4 energy;
uniform float time;
uniform float angle;
uniform int theme;
const vec2 size = vec2(1672., 941.);
const float tau = 6.2831853;
#define bass energy.x
#define middle energy.y
#define treble energy.z
#define beat energy.w

// 计算一维噪声，给相邻音轨不同的粗糙度。
float grain(float n) {
  return fract(52.982 * fract(n * .06711056));
}

// 计算余弦波峰，不使用负数的非整数次幂。
float lobe(float x, float sharpness) {
  return pow(max(0., cos(x)), sharpness);
}

// 用局部半径和角度模拟唱片刻纹、分轨空白及随入射角变化的反射。
vec3 vinyl(float r, float a, vec3 ink, vec3 light) {
  float run = r * 164. + .095 * sin(a - angle);
  float rough = grain(floor(run));
  float rings = .76 + .17 * sin(run * tau) + .24 * rough;
  float separation = smoothstep(.005, .021, abs(fract(r * 7.1) - .48));
  float bands = .83 + .17 * separation;
  float sweep = a + .11 * sin(time * .72) + .06 * beat;
  float spec = lobe(2. * sweep, 18.) + .31 * lobe(2. * sweep, 3.)
             + .68 * lobe(2. * sweep + 3.33, 12.);
  float fleck = lobe(a * 3. - angle * 3. + r * .85, 9.);
  float rim = smoothstep(.982, 1., r);
  vec3 grooves = ink * (.8 + rough * .38) + light * (.04 + .08 * fleck +
    spec * (.43 + .22 * bass + .21 * beat) * (.46 + .54 * r));
  return grooves * rings * bands + rim * light * .63;
}

// 二维连续噪声。相邻网格共享角点，流体跨格时不会跳变。
float field(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3. - 2. * f);
  vec4 n = dot(cell,vec2(1.,157.)) + vec4(0.,1.,157.,158.);
  // 避免显卡对大角度 sin 的精度差异被放大成接缝。
  vec4 h = fract(n * .1031);
  h *= h + 33.33;
  h = fract(h * (h + h));
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
}

// 叠加逆向滑动的细丝和大尺度湍流，横轴沿流向，纵轴为截面。
float filamentFlow(vec2 p) {
  float curl = field(p * .48);
  p.y += curl * 2.;
  return .48 * curl + .32 * field(p) + .2 * field(p * 3.7 + vec2(time,0.));
}

// 两条不同深度的星云穿过视野，在近处形成更宽、移动更快的尘埃带。
vec3 nebula(vec3 sky, float r) {
  float x = uv.x;
  float nearAxis = .8 - .74 * pow(max(.65-x,0.),2.) +
    .056 * sin(x*7. - time*.54) + .031 * sin(x*12. + time*.32);
  float farAxis = .05 + .35*x + .12*sin(5.*x + time*.26);
  float nearY = uv.y - nearAxis;
  float farY = uv.y - farAxis;
  float drift = filamentFlow(vec2(x*7.-time*.86, nearY*19.));
  float haze = filamentFlow(vec2(x*5.+time*.34, farY*13.));
  float nearCloud = exp(-abs(nearY + (drift-.5)*.14)*12.) * drift;
  float farCloud = exp(-abs(farY + (haze-.5)*.17)*9.) * haze;
  float light = nearCloud + farCloud;
  vec3 dust = mix(vec3(.19,.37,1.),vec3(.78,.35,1.),haze);
  return sky * (.65 + .58*drift) + dust * light * (.75 + middle + .34*beat)
    * smoothstep(.72,1.1,r);
}

// 星流以唱片的极坐标为轨道，半径增长时延迟相位，形成两条旋臂。
vec3 galaxy(vec3 sky, float r, float a) {
  sky = nebula(sky,r);
  float phase = a * 2. - r * 8.5 - angle * 2.;
  float arms = lobe(phase + .2 * sin(a * 7. + r * 15.), 5.);
  float cloud = texture(plate, vec2(.05 + r * .43, .755 + .075 * sin(a - angle))).b;
  vec3 frost = mix(vec3(.38,.56,1.), vec3(.97,.58,1.), .5 + .5 * sin(a * 3. + time * .4));
  vec3 surface = vinyl(r, a - 1.11, vec3(.048,.064,.22), frost);
  surface += frost * (arms * .52 + .08) * cloud * (.75 + middle);
  float stream = lobe(phase + r * 4. - time, 4.);
  sky *= .91 + .32 * stream + .28 * treble + .24 * beat;
  // 保留横过下缘的原有星尘，不让圆盘截断前景。
  float front = smoothstep(.63,.82,uv.y) * smoothstep(.16,.6,sky.b);
  float edge = exp(-abs(r - 1.) * 17.);
  return mix(surface + sky * .56, sky, max(front, smoothstep(.985,1.005,r))) +
    frost * edge * (.11 + .28 * beat + .14 * stream);
}

// 吸积盘按半径差速旋转，使用圆周坐标避免极角接缝。前方流束单独向右喷射。
vec3 accretion(vec3 base, float r, float a) {
  float phase = a + time*.48 / max(1.,r*r);
  vec2 radial = vec2(cos(phase),sin(phase));
  float corona = filamentFlow(radial*4. + vec2(0.,r*18.));
  float radius = 1.12 + .096*sin(phase*4.) + .14*(corona-.5);
  float flare = exp(-abs(r-radius)*11.) * smoothstep(.99,1.08,r);
  float x = uv.x;
  float axisY = .49 + .31*x + .12*(1.-exp(-x*7.));
  float y = uv.y-axisY-.025*sin(x*8.-time*.72);
  float jet = filamentFlow(vec2(x*9.-time*2.1,y*36.));
  float ribbon = exp(-abs(y+(jet-.5)*.18)*25.);
  float fire = flare*corona + ribbon*jet;
  vec3 heat = mix(vec3(1.,.22,.025), vec3(1.,.76,.34),fire);
  return base * (.58 + .81*mix(corona,jet,smoothstep(.49,.7,uv.y))) +
    heat * fire * (1.1 + bass*.52 + beat*.35);
}

// 让光斑沿引力环绕行。前方等离子流遮挡唱片下部，右侧维持深黑。
vec3 eclipse(vec3 plasma, float r, float a) {
  plasma = accretion(plasma,r,a);
  vec3 copper = vec3(1.,.55,.23);
  float arc = lobe(a * 3. + time * 1.4 - r * 3., 4.);
  float current = lobe(uv.x * 13. - time * 2.8 + uv.y * 4., 3.);
  float edge = exp(-abs(r - 1.) * 14.);
  vec3 surface = vinyl(r, a - .79, vec3(.044,.026,.019), copper);
  surface += copper * edge * (.12 + arc * .29 + beat * .24);
  float mask = (1. - smoothstep(.976,1.01,r)) * (1. - smoothstep(.04,.35,plasma.r));
  float hot = mix(arc, current, smoothstep(.5,.67,uv.y));
  plasma *= .9 + .5 * hot + .28 * bass + beat * .24;
  return plasma + mask * surface + copper * plasma.r * (arc * .22 + treble * .12);
}

// 按水平位置计算极光下沿，沿高度衰减。湖中镜像共享光幕相位，叠加水波斜率。
vec3 northernLights(vec2 point) {
  float x = point.x;
  float fold = field(vec2(x*6.-time*.31,time*.18));
  float baseY = .23 + .115*sin(x*7.+time*.38) + .23*(fold-.5);
  float ray = field(vec2(x*110.+fold*12.-time*1.5, time*.42));
  float h = baseY-point.y + .016*ray;
  float curtain = smoothstep(-.025,.018,h)*exp(-max(h,0.)*9.);
  vec3 rays = vec3(.12,1.,.59)*curtain*(.28+ray*.74);
  return (rays + vec3(.35,.1,.67)*exp(-abs(h+.018)*63.)) * (.55+middle);
}

// 独立计算光幕的垂直光丝与湖水波前；山脊保持稳定，倒影随涟漪明暗交替。
vec3 aurora(vec3 landscape, float r, float a) {
  float x = uv.x;
  float column = x * 48. + time * .68 + 2. * sin(x * 15. + time * .4);
  float curtain = .5 + .5 * sin(column + uv.y * 3.);
  float filament = lobe(column * 7. + time + 6.*field(vec2(x*22.,time*.32)), 4.);
  float green = smoothstep(.03, .39, landscape.g - landscape.b * .78 - landscape.r * .22);
  float lake = smoothstep(.61, .65, uv.y);
  float wave = sin(44. * r - time * 4. + .7 * sin(a * 6. + time));
  float mountain = .56 - .53*abs(x-.5);
  float sky = 1.-smoothstep(mountain-.1,mountain,uv.y);
  float slope = field(vec2(x*11.+time*.35,uv.y*175.-time*2.))-.5;
  vec2 mirror = vec2(x+.045*slope, .54-(uv.y-.62)*1.43+.08*slope+.025*wave);
  vec3 glow = northernLights(mix(uv,mirror,lake));
  landscape *= 1.-.57*green*sky;
  landscape += glow*(sky+lake*.65);
  float mist = filamentFlow(vec2(x*6.-time*.37,uv.y*21.));
  landscape += vec3(.32,.65,.87)*mist*exp(-abs(uv.y-.59+.08*(mist-.5))*31.);
  vec3 mint = vec3(.28,1.,.76);
  float light = curtain * (.21 + .42 * middle) + filament * (.07 + .31 * treble);
  landscape += green * mint * (light - .14 + .2 * beat) * mix(1.,.55,lake);
  landscape += lake * mint * (.05 + .11 * bass) * (.5 + .5 * wave);
  vec3 surface = vinyl(r, a - 1.18, vec3(.006,.078,.12), mint);
  float reflection = lobe(column * .45 + .1 * wave, 4.);
  surface += vec3(.02,.75,.47) * reflection * (.34 + .46 * middle);
  surface += landscape * .22 + mint * (.04 + beat * .1) * (.5 + .5 * wave) + glow*.36;
  float ripple = lobe(r * 32. - time * 4., 9.) * exp(-abs(r-1.)*6.);
  return mix(surface,landscape,smoothstep(.985,1.005,r)) + ripple * mint * (.16 + beat * .35);
}

// 逆投影到唱片局部平面。斜放的圆盘围绕自身法线转动，轮廓始终固定。
void main() {
  vec2 offset = (uv * size - disc.xy) / disc.z;
  vec2 p = vec2(dot(offset,axis), dot(offset,vec2(-axis.y,axis.x)) / disc.w);
  float r = length(p);
  float a = atan(p.y,p.x);
  vec3 base = texture(plate,uv).rgb;
  vec3 result;
  if (theme == 0) result = galaxy(base,r,a);
  else if (theme == 1) result = eclipse(base,r,a);
  else result = aurora(base,r,a);
  color = vec4(result,1.);
}`;

/** 顶点阶段直接积分轨道相位，以景深控制微粒大小和前后遮挡。 */
export const particleVertex = `#version 300 es
precision highp float;
uniform float time;
uniform int theme;
uniform vec4 energy;
uniform vec4 disc;
uniform vec2 axis;
uniform float scale;
out vec4 glow;

// 从粒子编号生成跨帧固定的轨道参数。
float hash(float v) {
  return fract(sin(v * 63.31 + 4.1) * 17819.);
}

// 根据粒子深度和主题计算其屏幕位置、色温、大小及闪烁强度。
void main() {
  float id = float(gl_VertexID);
  float seed = hash(id);
  float z = hash(id+218.4);
  float phase = hash(id+89.1) * 6.2831853;
  float a = phase + time * (.09 + z * .14);
  float radius = .84 + seed * .45 + energy.w * .04;
  vec3 tint = vec3(.66,.72,1.);
  if (theme == 0) {
    radius = .3 + 1.16 * seed + .075 * sin(a * 2. - time * .4);
    a += radius * 4.25 + time * .08 / radius;
    tint = mix(tint, vec3(1.,.7,.96),seed);
  } else if (theme == 1) {
    a = phase - time * (.22 + z * .18);
    radius = 1. + seed * seed * .44;
    tint = vec3(1.,.49,.14);
  }
  vec2 p = vec2(cos(a),sin(a) * disc.w) * radius;
  vec2 pos = (disc.xy + disc.z * mat2(axis,vec2(-axis.y,axis.x)) * p) / vec2(1672.,941.);
  if (theme == 2) {
    pos = vec2(seed + .014*sin(time*.4+phase),fract(phase + time*(.007+.022*z)));
    tint = vec3(.54,1.,.92);
  }
  float spark = pow(.5 + .5*sin(time*(1.+z*2.) + phase * 13.),4.);
  float opacity = (.22 + .78*spark) * (.45 + energy.z*1.8 + energy.w*.44);
  gl_Position = vec4(pos * vec2(2.,-2.) + vec2(-1.,1.),0.,1.);
  gl_PointSize = max(1.,scale * (1.7 + z*z*z * (4.+energy.z*8.)));
  glow = vec4(tint,opacity);
}`;

/** 将粒子画成中心明亮、边缘柔和的点光源。 */
export const particleFragment = `#version 300 es
precision mediump float;
in vec4 glow;
out vec4 color;
// 径向衰减避免粒子出现矩形边界。
void main() {
  float d = length(gl_PointCoord - .5)*2.;
  color = vec4(glow.rgb,glow.a * pow(max(0.,1.-d),2.));
}`;
