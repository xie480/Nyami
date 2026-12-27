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
uniform vec4 disc;
uniform vec2 axis;
uniform vec4 energy;
uniform vec2 wavefront[6];
uniform float time;
uniform float angle;
uniform int theme;
const vec2 size = vec2(1672., 941.);
const float tau = 6.2831853;
#define bass energy.x
#define middle energy.y
#define treble energy.z
#define beat energy.w

// 重拍从盘心向外传递，薄亮边后跟柔和余辉。起伏幅度由传入的频段决定。
float crest(float distanceAlong, float width) {
  float sum = 0.;
  for (int i=0;i<6;i++) {
    float age = wavefront[i].x;
    float d = (distanceAlong-age)/width;
    float envelope = smoothstep(0.,.105,age)*(1.-smoothstep(.32,1.,age));
    sum += wavefront[i].y*envelope*exp(-d*d);
  }
  return sum/(1.+.55*sum);
}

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
  // 在斜视的远端渐隐亚像素刻纹，避免密集同心圆出现摩尔纹。
  float detail = 1.-smoothstep(.37,1.1,fwidth(run));
  float rings = .88 + detail*(.17*sin(run*tau)+.24*(rough-.5));
  float separation = smoothstep(.005, .021, abs(fract(r * 7.1) - .48));
  float bands = .83 + .17 * separation;
  float sweep = a + .11 * sin(time * .72) + .15 * beat;
  float spec = lobe(2. * sweep, 18.) + .31 * lobe(2. * sweep, 3.)
             + .68 * lobe(2. * sweep + 3.33, 12.);
  float fleck = lobe(a * 3. - angle * 3. + r * .85, 9.);
  float rim = smoothstep(.982, 1., r);
  vec3 grooves = ink * (.8 + rough * .38) + light * (.04 + .08 * fleck +
    spec * (.43 + .22 * bass + .21 * beat) * (.46 + .54 * r));
  float wash = crest((r-.28)*.39,.041);
  float glint = lobe(sweep*4.+.4,68.) * (.16+treble);
  return grooves*rings*bands + light*(rim*(.56+.36*beat) +
    wash*(.16+.32*spec) + glint*r*r);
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

// 多层旋转噪声形成星云、山脊与流体的细节，各层方向不同以免出现网格。
float turbulence(vec2 p) {
  float sum = 0.;
  float weight = .52;
  for (int i=0; i<5; ++i) {
    sum += weight * field(p);
    p = mat2(1.64,1.23,-1.23,1.64)*p + 13.71;
    weight *= .49;
  }
  return sum;
}

// 不同视差的恒星层，星点的亮度由视距和衍射光芒共同决定。
float stars(vec2 p, float scale, float speed) {
  vec2 q = p*scale + vec2(speed*time, .23*speed*time);
  vec2 cell = floor(q);
  float id = dot(cell,vec2(1.,157.));
  vec2 d = fract(q)-.5-.69*(vec2(grain(id),grain(id+27.))-.5);
  float k = grain(id*1.31);
  float core = exp(-length(d)*scale*.76);
  float rays = exp(-min(abs(d.x),abs(d.y))*130.-length(d)*11.);
  return (core + rays*pow(k,30.))*pow(k,6.)*(.83+.32*sin(id+time*1.55));
}

// 按星云截面生成弯曲的气体和细密尘埃。大尺度涡旋带动丝状结构沿臂迁移。
vec3 spiral(vec2 p, float drift) {
  vec2 advected = vec2(p.x*3.-drift,p.y*6.);
  float bend = turbulence(advected);
  float dust = turbulence(advected*vec2(2.,4.) + vec2(-drift,bend*5.));
  float d = p.y + (bend-.5)*.31 + (dust-.5)*.094;
  float density = exp(-abs(d)*12.) * (.34 + 2.*dust*dust);
  float streak = exp(-abs(d)*84.) * (.33+1.45*dust);
  vec3 tone = mix(vec3(.12,.26,1.), vec3(.95,.34,1.),smoothstep(.28,.78,bend));
  float lace = field(vec2(p.x*52.-drift*7., d*156.+dust*6.));
  float grains = stars(p,84.,.9)*smoothstep(.13,.63,density);
  return tone*density*(.56+.78*lace) + vec3(.58,.72,1.)*
    (streak*.74 + grains*(1.4+treble*4.) + .36*density*lobe(d*183.+5.*lace,7.));
}

// 银河前景越过盘沿，远处星河和盘内双旋臂按独立角速度绕轴展开。
vec3 galaxy(float r, float a) {
  vec2 p = uv*vec2(1.77778,1.);
  float t = time*.16;
  vec3 sky = vec3(.008,.014,.055);
  float depth = turbulence(p*4.+vec2(t*.21,0.));
  sky += vec3(.065,.104,.35)*depth*depth;
  vec2 orbit = vec2(cos(a-angle*.5),sin(a-angle*.5));
  float dust = turbulence(orbit*3. + r*4.);
  float lane = r-1.075-.11*sin(3.*a-t)-.19*(dust-.5)-.095*beat;
  sky += vec3(.41,.25,1.)*exp(-abs(lane)*12.)*(.45+dust);
  sky += spiral(vec2(p.x,p.y-.09-.14*sin(p.x*3.+t)),t*.58)*.65;
  float star = stars(p,52.,.28)+stars(p,19.,.15)*1.6;
  sky += vec3(.78,.83,1.)*star*(1.+treble);
  float arms = lobe(a*2.-r*8.5-angle*2.+1.6*dust,5.);
  vec3 frost = mix(vec3(.38,.56,1.),vec3(.97,.58,1.),.5+.5*sin(a*3.+t));
  vec3 surface = vinyl(r,a-1.11,vec3(.048,.064,.22),frost);
  surface += frost*(arms*.52+.08)*dust*(.75+middle)+star*.32;
  float edge = exp(-abs(r-1.)*65.);
  vec3 result = mix(surface,sky,smoothstep(.993,1.005,r))+frost*edge*(.54+.44*beat);
  float curve = .805-.30*(p.x-.94)*(p.x-.94)+.043*sin(p.x*5.-t*2.)+
    .039*beat*cos(p.x*4.-t);
  vec3 stream = spiral(vec2(p.x,p.y-curve),t*1.5);
  result += stream*(.74+middle*.38)*smoothstep(.79,1.04,r);
  // 星尘被波前推离唱片，分叉处保留细小的蓝白高光。
  float arc = crest(.27+(r-1.)*.53+.069*(dust-.5),.044)*smoothstep(.98,1.08,r);
  result += mix(frost,vec3(.46,.84,1.),dust)*arc*(.25+dust+star);
  result += vec3(.46,.35,.88)*stars(p,72.,.72)*(.55+treble*3.);
  return result;
}

// 引力环使用连续圆周坐标差速旋转，盘前方的流束沿抛物线向远处延伸。
vec3 eclipse(float r, float a) {
  float phase = a + time*.39/max(1.,r*r);
  vec2 orbit = vec2(cos(phase),sin(phase));
  float eddy = turbulence(orbit*3.+r*7.);
  float radius = r-1.16-.22*(eddy-.5)-.035*sin(phase*7.)-.114*beat;
  float gas = turbulence(orbit*7.+radius*28.+eddy*4.);
  float flare = exp(-abs(radius)*8.)*(.1+2.9*gas*gas);
  float thread = exp(-abs(radius+.12*(gas-.5))*70.);
  float x = uv.x;
  float surge = crest((x-.14)*.78,.105);
  float y = uv.y-(.49+.70*x-.265*x*x+.012*sin(time*.67+x*6.)+.013*surge);
  vec2 flow = vec2(x*5.-time*.79,y*39.);
  float swirl = turbulence(flow*.42);
  float jet = turbulence(flow+vec2(0.,swirl*3.));
  float filament = turbulence(flow*vec2(2.,4.)+jet*3.);
  float d = (y+.052*(swirl-.5)+.023*(jet-.5))/(1.+.46*beat+.58*surge);
  float fire = exp(-abs(d)*24.)*(.2+jet*jet*3.4)*(.25+filament*1.7);
  fire += exp(-abs(d)*147.)*(1.+filament);
  float strands = lobe(d*420.+jet*9.+filament*6.,5.);
  fire += strands*exp(-abs(d)*19.)*(.55+treble*2.+surge);
  vec3 copper = vec3(1.,.53,.22);
  vec3 sky = vec3(.009,.004,.011)+stars(uv*vec2(1.78,1.),29.,-.09)*.52;
  vec3 surface = vinyl(r,a-.79,vec3(.047,.028,.018),copper);
  float rim = exp(-abs(r-1.)*115.)*2.2+exp(-abs(r-1.)*20.)*.46;
  float heat = rim + (flare+thread*.64)*smoothstep(.98,1.1,r)+fire;
  float gasWave = crest(.26+(r-1.)*.64+.045*(gas-.5),.05);
  heat += gasWave*gas*1.6*smoothstep(1.,1.08,r);
  heat *= .77+.32*bass+.57*beat;
  vec3 light = vec3(1.-exp(-heat*2.1),1.-exp(-heat*heat*.41),1.-exp(-heat*heat*.15));
  return mix(surface,sky,smoothstep(.99,1.,r))+light+
    vec3(.04,.2,.14)*min(1.,heat)*(.62+surge);
}

// 对光幕沿视线分层积分。远近幕帘的褶皱、弧度和漂移速度分别变化。
vec3 northernLights(vec2 p) {
  vec3 glow = vec3(0.);
  for(int i=0;i<7;++i) {
    float z = float(i)/7.;
    float x = p.x + z*.17 + time*.033;
    float fold = field(vec2(x*6.,z*.6+time*.17));
    float base = .24+.17*sin(x*7.+time*.24)+.19*(fold-.5)+.15*z;
    float sweep = crest(abs(p.x-.5)*1.43,.16);
    float h = base-p.y-.062*beat+.087*sweep+.026*sin(32.*x+time)*middle;
    float ray = field(vec2(x*157.+fold*21.,time*.54+z));
    float veil = smoothstep(-.018,.014,h)*exp(-max(0.,h)*8.);
    float silk = field(vec2(x*420.+fold*37.,z+time*.63));
    glow += mix(vec3(.09,.88,.47),vec3(.16,.56,1.),min(1.,sweep*.76))*
      veil*(.085+.35*ray*ray+silk*silk*(.09+.46*treble));
    glow += vec3(.32,.095,.75)*exp(-abs(h+.009)*72.)*.22;
  }
  return glow*(.69+middle*.54+.46*beat);
}

// 视差山谷随观察位置平移，按山脊距离和坡面噪声绘制积雪。
vec3 valley(vec2 p, vec3 sky) {
  for (int i=0;i<3;++i) {
    float z = float(i);
    float x = p.x+.036*sin(time*.16+z*.57)+5.*z;
    float ridge = turbulence(vec2(x*14.,z*7.))+.045*field(vec2(x*390.,z));
    float y = p.y-(.54+.034*z-.50*abs(p.x-.5)+.23*(ridge-.5));
    float crag = field(vec2(x*177.-y*111.,y*80.));
    float slope = turbulence(vec2(x*63.+y*23.+crag*.44,y*17.)) + .1*(field(p*530.)-.5);
    float snow = smoothstep(.31,.77,slope-y*2.6+.17*(crag-.5));
    vec3 rock = mix(vec3(.016,.07,.14),vec3(.54,.92,1.),snow);
    rock += vec3(.1,.53,.46)*exp(-abs(y)*65.)*(.48+.52*beat);
    rock = mix(rock,vec3(.12,.24,.37),.14*(2.-z));
    sky = mix(sky,rock*(.56+.21*z),smoothstep(-.002,.002,y));
  }
  return sky;
}

// 湖面法线扰动镜像视线，山谷与极光在水面上下共用同一套空间坐标。
vec3 aurora(float r, float a) {
  float lake = smoothstep(.615,.62,uv.y);
  float depth = max(0.,uv.y-.618);
  float wave = sin(44.*r-time*4.+.7*sin(a*6.+time));
  float front = crest((r-.34)*.55,.046);
  float slope = field(vec2(uv.x*21.+time*.48,uv.y*246.-time*2.))-.5;
  slope += .16*front*wave;
  vec2 p = uv-lake*vec2(.046*slope,2.*depth+(.01+.19*depth)*slope+.012*wave);
  vec3 glow = northernLights(p);
  vec3 sky = mix(vec3(.008,.022,.09),vec3(.017,.27,.37),p.y*1.48);
  sky += glow+stars(p*vec2(1.78,1.),32.,.11)*.74;
  vec3 world = valley(p,sky);
  float mist = turbulence(vec2(p.x*5.-time*.28,p.y*21.));
  world += vec3(.35,.72,.88)*mist*exp(-abs(p.y-.593+.07*(mist-.5))*30.);
  world *= 1.-lake*(.33-.39*slope);
  vec3 mint = vec3(.22,1.,.76);
  vec3 surface = vinyl(r,a-1.18,vec3(.006,.078,.12),mint);
  surface += world*.39+glow*.25+mint*(.04+beat*.1)*(.5+.5*wave);
  float ripple = lobe(r*32.-time*4.,9.)*exp(-abs(r-1.)*6.);
  float foam = front*(.48+.28*wave+.34*slope)*lake;
  return mix(surface,world,smoothstep(.985,1.005,r))+mint*(ripple*(.16+beat*.35)+foam);
}

// 逆投影到唱片局部平面。斜放的圆盘围绕自身法线转动，轮廓始终固定。
void main() {
  vec2 offset = (uv * size - disc.xy) / disc.z;
  vec2 p = vec2(dot(offset,axis), dot(offset,vec2(-axis.y,axis.x)) / disc.w);
  float r = length(p);
  float a = atan(p.y,p.x);
  vec3 result;
  if (theme == 0) result = galaxy(r,a);
  else if (theme == 1) result = eclipse(r,a);
  else result = aurora(r,a);
  // 给曲目信息留出暗部，避免流动的高光穿过字形。
  vec2 center = theme==0 ? vec2(.22,.38) : theme==1 ? vec2(.78,.47) : vec2(.5,.41);
  vec2 delta = (uv-center)*vec2(4.,6.);
  result *= 1.-.57*exp(-dot(delta,delta));
  color = vec4(result,1.);
}`;

/** 顶点阶段直接积分轨道相位，以景深控制微粒大小和前后遮挡。 */
export const particleVertex = `#version 300 es
precision highp float;
uniform float time;
uniform int theme;
uniform vec2 wavefront[6];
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
  // 弹出一簇粒子后逐渐消散，静音时维持原轨道。
  float burst = wavefront[0].y * (1.-smoothstep(.25,.76,wavefront[0].x));
  if (seed>.69) radius += burst*wavefront[0].x*(.45+z);
  vec2 p = vec2(cos(a),sin(a) * disc.w) * radius;
  vec2 pos = (disc.xy + disc.z * mat2(axis,vec2(-axis.y,axis.x)) * p) / vec2(1672.,941.);
  if (theme == 2) {
    pos = vec2(seed + .014*sin(time*.4+phase),fract(phase + time*(.007+.022*z)));
    tint = vec3(.54,1.,.92);
  }
  float spark = pow(.5 + .5*sin(time*(1.+z*2.) + phase * 13.),4.);
  float opacity = (.22 + .78*spark) * (.42 + energy.z*2.6 + energy.w*.78);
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
