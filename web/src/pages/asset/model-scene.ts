/** Shows one GLB file with three.js: light, shadow, camera and animations. */
import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  Box3,
  DirectionalLight,
  type Material,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { isMotionReduced } from '../../lib/motion.ts';

const MIN_FRAME_MS = 15;
const MAX_ANIMATION_STEP = 0.1;
const FADE_SECONDS = 0.25;

export class ModelScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(32, 1, 0.01, 500);
  private readonly controls: OrbitControls;
  private readonly environment: Texture;
  private readonly keyLight = new DirectionalLight(0xfff3e4, 2.4);
  private readonly rimLight = new DirectionalLight(0xdfeaff, 1.1);
  private readonly floor = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.3 }));
  private readonly clay = new MeshStandardMaterial({ color: 0xb9b9b9, roughness: 0.8 });
  private readonly resizeObserver: ResizeObserver;
  /** The meshes of the model with the materials they came with. */
  private readonly painted = new Map<Mesh, Material | Material[]>();
  private clips: AnimationClip[] = [];
  private mixer?: AnimationMixer;
  private action?: AnimationAction;
  private lastFrame = performance.now();
  private isDestroyed = false;

  /** Throws when the browser has no WebGL. */
  constructor(container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.append(this.renderer.domElement);

    const generator = new PMREMGenerator(this.renderer);
    this.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    generator.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.55;

    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.radius = 5;
    this.keyLight.shadow.normalBias = 0.02;
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.keyLight, this.keyLight.target, this.rimLight, this.floor);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = Math.PI * 0.54;
    this.controls.autoRotate = !isMotionReduced();
    this.controls.autoRotateSpeed = 1.1;
    this.controls.addEventListener('start', () => {
      this.controls.autoRotate = false;
    });

    this.resizeObserver = new ResizeObserver(() => this.resize(container));
    this.resizeObserver.observe(container);
    this.renderer.setAnimationLoop(this.render);
  }

  /** Resolves to false when the scene was closed in the meantime. */
  async load(url: string): Promise<boolean> {
    const { scene: model, animations } = await new GLTFLoader().loadAsync(url);
    if (this.isDestroyed) {
      disposeMeshes(model);
      return false;
    }
    model.traverse(object => {
      if (!(object instanceof Mesh)) return;
      // Blender adds this shape to every file with a skeleton, to draw the bones.
      if (object.name.startsWith('Icosphere')) {
        object.visible = false;
        return;
      }
      object.castShadow = true;
      object.receiveShadow = true;
      // The bounds are those of the rest pose, so an animated limb would disappear at the edge.
      object.frustumCulled = false;
      this.painted.set(object, object.material);
    });
    this.scene.add(model);
    model.updateMatrixWorld(true);
    this.frame();
    this.clips = animations;
    this.mixer = new AnimationMixer(model);
    return true;
  }

  play(name: string): void {
    const clip = this.clips.find(item => item.name === name);
    if (!clip || !this.mixer) return;
    const next = this.mixer.clipAction(clip);
    if (next === this.action) return;
    next.reset().fadeIn(FADE_SECONDS).play();
    this.action?.fadeOut(FADE_SECONDS);
    this.action = next;
  }

  setLook({ isClay, isWireframe }: { isClay: boolean; isWireframe: boolean }): void {
    for (const [mesh, material] of this.painted) {
      mesh.material = isClay ? this.clay : material;
      for (const item of [mesh.material].flat()) {
        if ('wireframe' in item) item.wireframe = isWireframe;
      }
    }
  }

  destroy(): void {
    this.isDestroyed = true;
    this.resizeObserver.disconnect();
    this.renderer.setAnimationLoop(null);
    this.setLook({ isClay: false, isWireframe: false });
    disposeMeshes(this.scene);
    this.clay.dispose();
    this.environment.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** Points camera, lights and floor at the model, whatever its size. */
  private frame(): void {
    const bounds = new Box3();
    for (const mesh of this.painted.keys()) bounds.expandByObject(mesh, true);
    const center = bounds.getCenter(new Vector3());
    const radius = bounds.getSize(new Vector3()).length() / 2;
    const around = (x: number, y: number, z: number) =>
      new Vector3(x, y, z).multiplyScalar(radius).add(center);

    this.controls.target.copy(center);
    this.controls.minDistance = radius * 0.8;
    this.controls.maxDistance = radius * 9;
    this.camera.position.copy(around(1.9, 1.15, 3.2));
    this.camera.near = radius / 50;
    this.camera.far = radius * 40;
    this.camera.updateProjectionMatrix();

    this.keyLight.position.copy(around(2, 3.4, 2.2));
    this.keyLight.target.position.copy(center);
    this.rimLight.position.copy(around(-3, 2, -3));
    const shadow = this.keyLight.shadow.camera;
    shadow.left = shadow.bottom = -radius * 1.7;
    shadow.right = shadow.top = radius * 1.7;
    shadow.near = radius * 0.5;
    shadow.far = radius * 9;
    shadow.updateProjectionMatrix();
    this.floor.scale.setScalar(radius * 14);
    this.floor.position.y = bounds.min.y;
  }

  private resize({ clientWidth, clientHeight }: HTMLElement): void {
    if (!clientWidth || !clientHeight) return;
    this.renderer.setSize(clientWidth, clientHeight);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
  }

  private readonly render = (time: number): void => {
    const elapsed = time - this.lastFrame;
    if (elapsed < MIN_FRAME_MS) return;
    this.lastFrame = time;
    this.mixer?.update(Math.min(MAX_ANIMATION_STEP, elapsed / 1000));
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}

function disposeMeshes(root: Object3D): void {
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat()) {
      for (const value of Object.values(material)) {
        if (value instanceof Texture) value.dispose();
      }
      material.dispose();
    }
  });
}
