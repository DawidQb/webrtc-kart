import * as THREE from 'three';
import { ITEMS } from './items';

/**
 * The shapes of the power-ups, made once per race. `root` faces +z; everything is low-poly like
 * the karts.
 */
export class ItemModels {
  private readonly trash: { dispose(): void }[] = [];

  private keep<T extends { dispose(): void }>(x: T): T {
    this.trash.push(x);
    return x;
  }

  private standard(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
    return this.keep(new THREE.MeshStandardMaterial({ color, flatShading: true, ...extra }));
  }

  private readonly boxGeo = this.keep(new THREE.BoxGeometry(1.3, 1.3, 1.3));
  private readonly coreGeo = this.keep(new THREE.OctahedronGeometry(0.42, 0));
  private readonly boxMat = this.standard(0x7c4dff, {
    emissive: 0x3d1aff,
    emissiveIntensity: 0.5,
    transparent: true,
    opacity: 0.55,
  });
  private readonly coreMat = this.standard(0xffeb3b, {
    emissive: 0xffc107,
    emissiveIntensity: 0.9,
  });
  private readonly slickGeo = this.keep(new THREE.CircleGeometry(1.5, 20));
  private readonly blobGeo = this.keep(new THREE.IcosahedronGeometry(0.4, 1));
  private readonly slickMat = this.standard(0x111111, {
    roughness: 0.1,
    metalness: 0.8,
    transparent: true,
    opacity: 0.85,
  });
  private readonly puckGeo = this.keep(new THREE.CylinderGeometry(0.45, 0.45, 0.25, 16));
  private readonly puckMat = this.standard(0xff1744, {
    emissive: 0xff1744,
    emissiveIntensity: 1,
  });
  private readonly wood = this.standard(0xffa726, { emissive: 0xff6f00, emissiveIntensity: 0.35 });
  private readonly steel = this.standard(0xcfd8dc, { metalness: 0.5, roughness: 0.35 });
  private readonly red = this.standard(0xe53935, { emissive: 0xb71c1c, emissiveIntensity: 0.4 });
  private readonly rope = this.standard(0xfff3c4, { emissive: 0xffe082, emissiveIntensity: 0.4 });
  private readonly planks = this.keep(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      side: THREE.DoubleSide,
      emissive: 0x442200,
    }),
  );
  private readonly swirl = this.keep(
    new THREE.MeshBasicMaterial({
      color: 0xff4df0,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  );
  private readonly pull = this.keep(
    new THREE.MeshBasicMaterial({
      color: 0xff8a80,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    }),
  );
  private readonly bubbleGeo = this.keep(new THREE.SphereGeometry(1.85, 28, 18));
  private readonly boomerangGeo = this.keep(boomerangShape());
  private readonly rampGeo = this.keep(rampShape());
  private readonly ropeGeo = this.keep(
    new THREE.CylinderGeometry(0.05, 0.05, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5),
  );
  private readonly clawGeo = this.keep(new THREE.TorusGeometry(0.42, 0.11, 6, 14, Math.PI * 1.4));
  private readonly shoeGeo = this.keep(new THREE.TorusGeometry(0.42, 0.14, 8, 18, Math.PI));
  private readonly legGeo = this.keep(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 8));
  private readonly ringGeo = this.keep(new THREE.TorusGeometry(1, 0.045, 6, 36));
  private readonly coilGeo = this.keep(coilShape());

  box(): THREE.Group {
    const g = new THREE.Group();
    const cube = new THREE.Mesh(this.boxGeo, this.boxMat);
    cube.castShadow = true;
    g.add(cube, new THREE.Mesh(this.coreGeo, this.coreMat));
    return g;
  }

  slick(): THREE.Object3D {
    const g = new THREE.Group();
    const flat = new THREE.Mesh(this.slickGeo, this.slickMat);
    flat.rotation.x = -Math.PI / 2;
    flat.receiveShadow = true;
    g.add(flat, new THREE.Mesh(this.blobGeo, this.slickMat));
    return g;
  }

  puck(): THREE.Object3D {
    return new THREE.Mesh(this.puckGeo, this.puckMat);
  }

  boomerang(): THREE.Object3D {
    const m = new THREE.Mesh(this.boomerangGeo, this.wood);
    m.castShadow = true;
    return m;
  }

  ramp(): THREE.Object3D {
    const m = new THREE.Mesh(this.rampGeo, this.planks);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /** The first child is the rope (1 m along +z), the second the claw. */
  hook(): THREE.Object3D {
    const g = new THREE.Group();
    const claw = new THREE.Mesh(this.clawGeo, this.steel);
    claw.rotation.y = Math.PI / 2;
    g.add(new THREE.Mesh(this.ropeGeo, this.rope), claw);
    return g;
  }

  /** A horseshoe magnet with its poles forward, and three rings running into it. */
  magnet(): THREE.Object3D {
    const g = new THREE.Group();
    const shoe = new THREE.Mesh(this.shoeGeo, this.red);
    shoe.rotation.x = -Math.PI / 2;
    g.add(shoe);
    for (const side of [1, -1]) {
      const leg = new THREE.Mesh(this.legGeo, this.steel);
      leg.rotation.x = Math.PI / 2;
      leg.position.set(side * 0.42, 0, 0.15);
      g.add(leg);
    }
    for (let i = 0; i < 3; i++) g.add(new THREE.Mesh(this.ringGeo, this.pull));
    return g;
  }

  /** Two rings, one over the other, that close round a kart. */
  swirls(): THREE.Object3D {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(this.ringGeo, this.swirl);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
    }
    return g;
  }

  /** A coil one metre high, hanging down from the kart. */
  spring(): THREE.Object3D {
    return new THREE.Mesh(this.coilGeo, this.steel);
  }

  /** A soap bubble, with a skin of its own (it fades as it bursts). */
  bubble(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
    return new THREE.Mesh(this.bubbleGeo, this.keep(bubbleSkin()));
  }

  /** One of each, for compiling the shaders early. */
  samples(): THREE.Object3D[] {
    return [
      this.box(),
      this.slick(),
      this.puck(),
      this.boomerang(),
      this.ramp(),
      this.hook(),
      this.magnet(),
      this.swirls(),
      this.spring(),
      this.bubble(),
    ];
  }

  dispose(): void {
    for (const d of this.trash) d.dispose();
  }
}

/** Colours run over a soap bubble, strongest at its rim. */
function bubbleSkin(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
varying vec3 vN; varying vec3 vP; varying vec3 vO;
void main() {
  vO = position;
  vec4 at = modelViewMatrix * vec4(position, 1.);
  vN = normalize(normalMatrix * normal);
  vP = at.xyz;
  gl_Position = projectionMatrix * at;
}`,
    fragmentShader: /* glsl */ `
uniform float uTime, uFade;
varying vec3 vN; varying vec3 vP; varying vec3 vO;
void main() {
  float rim = 1. - abs(dot(normalize(vN), normalize(-vP)));
  float film = vO.y * 1.7 + sin(vO.x * 2.1 + uTime) * .7 + sin(vO.z * 1.7 - uTime * .8) * .7 + rim * 5.;
  vec3 c = .62 + .38 * cos(film + vec3(0., 2.1, 4.2));
  vec3 h = normalize(vec3(-.45, .75, .5));
  float shine = pow(max(dot(normalize(vN), h), 0.), 60.);
  gl_FragColor = vec4(c + shine, (.07 + .75 * rim * rim * rim + shine) * uFade);
}`,
  });
}

function boomerangShape(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.5);
  s.quadraticCurveTo(0.35, 0.35, 1.0, -0.45);
  s.quadraticCurveTo(1.05, -0.65, 0.82, -0.62);
  s.quadraticCurveTo(0.25, 0.0, 0, 0.08);
  s.quadraticCurveTo(-0.25, 0.0, -0.82, -0.62);
  s.quadraticCurveTo(-1.05, -0.65, -1.0, -0.45);
  s.quadraticCurveTo(-0.35, 0.35, 0, 0.5);
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSize: 0.04,
    bevelThickness: 0.04,
    bevelSegments: 1,
    curveSegments: 6,
  })
    .rotateX(Math.PI / 2)
    .translate(0, 0.06, 0);
}

/** A wedge of striped boards, as steep and as wide as the ramp in ItemSystem.rampLift. */
function rampShape(): THREE.BufferGeometry {
  const { rampLength: L, rampHeight: H, rampHalfWidth: W } = ITEMS;
  const pos: number[] = [];
  const col: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], hex: number) => {
    const k = new THREE.Color(hex);
    for (const p of [a, b, c, a, c, d]) {
      pos.push(...p);
      col.push(k.r, k.g, k.b);
    }
  };
  const n = 10;
  for (let i = 0; i < n; i++) {
    const [z0, z1] = [(i / n) * L, ((i + 1) / n) * L];
    const [y0, y1] = [(i / n) * H + 0.02, ((i + 1) / n) * H + 0.02];
    const hex = i % 2 ? 0xffd54f : 0xff7043;
    quad([-W, y0, z0], [W, y0, z0], [W, y1, z1], [-W, y1, z1], hex);
    for (const x of [-W, W]) quad([x, 0, z0], [x, 0, z1], [x, y1, z1], [x, y0, z0], 0x6d4c41);
  }
  quad([-W, 0, L], [W, 0, L], [W, H, L], [-W, H, L], 0x5d4037);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function coilShape(): THREE.BufferGeometry {
  const turns = 5;
  const pts = Array.from({ length: turns * 10 + 1 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * 0.4, -i / (turns * 10), Math.sin(a) * 0.4);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 10, 0.06, 5);
}
