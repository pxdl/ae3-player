import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { disposeLoadedScene, type LoadedScene } from "./model-scene.ts";

export interface ModelAnimationState {
    current: number;
    duration: number;
    playing: boolean;
}

export interface ModelViewportMemoryCounts {
    geometries: number;
    textures: number;
    programs: number;
}

/** Imperative Three.js owner for one model presentation surface. */
export class ModelViewport {
    private readonly viewport: HTMLElement;
    private readonly changed: () => void;
    private readonly renderer: THREE.WebGLRenderer;
    private readonly camera: THREE.PerspectiveCamera;
    private readonly scene: THREE.Scene;
    private readonly controls: OrbitControls;
    private readonly rotationControls: TransformControls;
    private readonly grid: THREE.GridHelper;
    private readonly resizeObserver: ResizeObserver;
    private loaded: LoadedScene | null = null;
    private viewRoot: THREE.Group | null = null;
    private mixer: THREE.AnimationMixer | null = null;
    private action: THREE.AnimationAction | null = null;
    private skeleton: THREE.SkeletonHelper | null = null;
    private frameId: number | null = null;
    private active = false;
    private disposed = false;
    private lastFrame = performance.now();
    private sceneRadius = 0;
    private rotationEnabled = false;
    private wireframe = false;
    private gridVisible = true;
    private skeletonVisible = false;
    private playing = false;
    private readonly reducedMotion: boolean;
    private readonly direction = new THREE.Vector3();
    private readonly pagehide = (): void => { this.setPlaying(false); };

    constructor(canvas: HTMLCanvasElement, viewport: HTMLElement, changed: () => void) {
        this.viewport = viewport;
        this.changed = changed;
        this.reducedMotion = typeof matchMedia === "function"
            && matchMedia("(prefers-reduced-motion: reduce)").matches;
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
        this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.toneMappingExposure = 1;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x080b0f);
        this.camera = new THREE.PerspectiveCamera(42, 1, 0.001, 100_000);
        this.camera.position.set(2.5, 1.8, 3.5);
        this.controls = new OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.07;
        this.controls.zoomToCursor = true;
        this.controls.screenSpacePanning = true;
        this.rotationControls = new TransformControls(this.camera, canvas);
        this.rotationControls.setMode("rotate");
        this.rotationControls.setSpace("world");
        this.rotationControls.setSize(1.15);
        this.rotationControls.showE = false;
        this.rotationControls.setColors(0xff5d67, 0x63d18b, 0x57a6ff, 0xffd166);
        this.rotationControls.addEventListener("dragging-changed", event => {
            const dragging = event.value === true;
            this.controls.enabled = !dragging;
            this.viewport.classList.toggle("rotating-model", dragging);
            if (!dragging) this.changed();
        });
        this.rotationControls.addEventListener("axis-changed", () => this.changed());
        this.scene.add(this.rotationControls.getHelper());
        const ambient = new THREE.AmbientLight(0xffffff, 0.6);
        ambient.name = "AE3_AMBIENT";
        this.scene.add(ambient);
        const sun1 = new THREE.DirectionalLight(0xffffff, 0.7);
        sun1.name = "AE3_SUN1";
        sun1.position.set(-1, 1, -1);
        this.scene.add(sun1);
        const sun2 = new THREE.DirectionalLight(0xffffff, 0.7);
        sun2.name = "AE3_SUN2";
        sun2.position.set(1, 1, 1);
        this.scene.add(sun2);
        this.grid = new THREE.GridHelper(20, 20, 0x294455, 0x15232d);
        this.grid.name = "MODEL_GRID";
        this.scene.add(this.grid);
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(viewport);
        window.addEventListener("pagehide", this.pagehide);
        this.resize();
    }

    /** Present a scene and transfer ownership to this viewport. */
    present(scene: LoadedScene): void {
        if (this.disposed) return;
        this.clear();
        this.loaded = scene;
        const pivot = new THREE.Box3().setFromObject(scene.root).getCenter(new THREE.Vector3());
        this.viewRoot = new THREE.Group();
        this.viewRoot.name = "MODEL_VIEW_ROTATION";
        this.viewRoot.position.copy(pivot);
        const viewOffset = new THREE.Group();
        viewOffset.name = "MODEL_VIEW_OFFSET";
        viewOffset.position.copy(pivot).multiplyScalar(-1);
        viewOffset.add(scene.root);
        this.viewRoot.add(viewOffset);
        this.scene.add(this.viewRoot);
        if (scene.model?.bones.length) {
            this.skeleton = new THREE.SkeletonHelper(scene.root);
            this.skeleton.visible = this.skeletonVisible;
            this.scene.add(this.skeleton);
        }
        this.applyWireframe(this.wireframe);
        this.mixer = new THREE.AnimationMixer(scene.root);
        if (scene.clips.length > 0) {
            this.selectClip(0);
            if (this.reducedMotion || !this.active) this.setPlaying(false);
        } else {
            this.playing = false;
        }
        if (this.rotationEnabled && scene.root.children.length > 0)
            this.rotationControls.attach(this.viewRoot);
        this.frame();
        if (this.active) this.startRendering();
        this.changed();
    }

    /** Clear the accepted scene and release its resources. */
    clear(): void {
        if (this.loaded === null && this.viewRoot === null
            && this.mixer === null && this.skeleton === null) return;
        this.action?.stop();
        this.action = null;
        this.mixer?.stopAllAction();
        if (this.loaded) this.mixer?.uncacheRoot(this.loaded.root);
        this.mixer = null;
        this.rotationControls.detach();
        this.controls.enabled = true;
        this.viewport.classList.remove("rotating-model");
        this.skeleton?.removeFromParent();
        this.skeleton?.dispose();
        this.skeleton = null;
        this.viewRoot?.removeFromParent();
        if (this.loaded) disposeLoadedScene(this.loaded);
        this.viewRoot = null;
        this.loaded = null;
        this.renderer.renderLists.dispose();
        this.sceneRadius = 0;
        if (!this.disposed) this.changed();
    }

    /** Enable or pause presentation without disposing the scene. */
    setActive(active: boolean): void {
        if (this.disposed) return;
        this.active = active;
        if (active) {
            if (this.action) this.action.paused = !this.playing;
            this.startRendering();
        } else {
            this.setPlaying(false);
            if (this.frameId !== null) cancelAnimationFrame(this.frameId);
            this.frameId = null;
        }
    }

    frame(): void {
        if (!this.loaded || !this.camera) return;
        const box = new THREE.Box3().setFromObject(this.viewRoot ?? this.loaded.root);
        if (box.isEmpty()) return;
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        const radius = Math.max(sphere.radius, 0.01);
        const distance = radius / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.25;
        const direction = new THREE.Vector3(1, 0.6, 1).normalize();
        this.sceneRadius = radius;
        this.camera.position.copy(sphere.center).addScaledVector(direction, distance);
        this.controls.target.copy(sphere.center);
        this.updateCameraRange();
        this.controls.minDistance = radius * 0.02;
        this.controls.maxDistance = radius * 100;
        this.controls.update();
        this.grid.scale.setScalar(Math.max(radius / 10, 0.01));
        this.grid.position.set(sphere.center.x, box.min.y, sphere.center.z);
    }

    setWireframe(value: boolean): void {
        if (this.wireframe === value) return;
        this.wireframe = value;
        this.applyWireframe(value);
        this.changed();
    }

    setGrid(value: boolean): void {
        if (this.gridVisible === value) return;
        this.gridVisible = value;
        this.grid.visible = value;
        this.changed();
    }

    setSkeleton(value: boolean): void {
        if (this.skeletonVisible === value) return;
        this.skeletonVisible = value;
        if (this.skeleton) this.skeleton.visible = value;
        this.changed();
    }

    setRotationEnabled(value: boolean): void {
        if (this.rotationEnabled === value) return;
        this.rotationEnabled = value;
        if (value && this.viewRoot?.children.length && this.loaded?.root.children.length)
            this.rotationControls.attach(this.viewRoot);
        else this.rotationControls.detach();
        this.controls.enabled = true;
        this.viewport.classList.toggle("rotating-model", value);
        this.changed();
    }

    selectClip(index: number): void {
        this.action?.stop();
        this.action = null;
        this.mixer?.stopAllAction();
        if (!this.loaded || !this.mixer || index < 0 || !this.loaded.clips[index]) {
            this.playing = false;
            this.changed();
            return;
        }
        const clip = this.loaded.clips[index]!;
        this.action = this.mixer.clipAction(clip);
        this.action.reset().play();
        this.playing = !this.reducedMotion;
        this.action.paused = !this.playing;
        this.changed();
    }

    setPlaying(value: boolean): void {
        const next = Boolean(value && this.action);
        if (this.playing === next) return;
        this.playing = next;
        if (this.action) this.action.paused = !next;
        this.changed();
    }

    seek(seconds: number): void {
        if (!this.action || !this.mixer) return;
        const duration = this.action.getClip().duration;
        const time = THREE.MathUtils.clamp(seconds, 0, Math.max(0, duration));
        this.playing = false;
        this.action.paused = true;
        this.action.time = time;
        this.mixer.update(0);
        this.changed();
    }

    animationState(): ModelAnimationState {
        const action = this.action;
        return {
            current: action?.time ?? 0,
            duration: action?.getClip().duration ?? 0,
            playing: Boolean(action && this.playing),
        };
    }

    orbit(azimuthDelta: number, polarDelta: number): void {
        if (!this.loaded) return;
        const offset = this.camera.position.clone().sub(this.controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta += azimuthDelta;
        spherical.phi = THREE.MathUtils.clamp(spherical.phi + polarDelta, 0.05, Math.PI - 0.05);
        spherical.makeSafe();
        this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
        this.controls.update();
        this.updateCameraRange();
        this.changed();
    }

    zoom(factor: number): void {
        if (!this.loaded || !Number.isFinite(factor) || factor <= 0) return;
        const offset = this.camera.position.clone().sub(this.controls.target);
        const distance = THREE.MathUtils.clamp(
            offset.length() / factor,
            this.controls.minDistance,
            this.controls.maxDistance,
        );
        if (offset.lengthSq() === 0) return;
        this.camera.position.copy(this.controls.target).add(offset.normalize().multiplyScalar(distance));
        this.controls.update();
        this.updateCameraRange();
        this.changed();
    }

    pan(horizontal: number, vertical: number): void {
        if (!this.loaded || this.sceneRadius <= 0) return;
        const offset = this.direction.set(horizontal, vertical, 0)
            .applyQuaternion(this.camera.quaternion).multiplyScalar(this.sceneRadius);
        this.camera.position.add(offset);
        this.controls.target.add(offset);
        this.controls.update();
        this.changed();
    }
    rotate(axis: "x" | "y" | "z", radians: number): void {
        if (!this.rotationEnabled || !this.viewRoot) return;
        this.direction.set(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0);
        this.viewRoot.rotateOnWorldAxis(this.direction, radians);
        this.viewRoot.updateMatrixWorld(true);
        this.updateCameraRange();
        this.changed();
    }

    memoryCounts(): ModelViewportMemoryCounts {
        const memory = this.renderer.info.memory;
        return {
            geometries: memory.geometries,
            textures: memory.textures,
            programs: this.renderer.info.programs?.length ?? 0,
        };
    }

    dispose(): void {
        if (this.disposed) return;
        this.setActive(false);
        this.disposed = true;
        this.clear();
        this.resizeObserver.disconnect();
        window.removeEventListener("pagehide", this.pagehide);
        this.rotationControls.dispose();
        this.controls.dispose();
        this.grid.dispose();
        this.renderer.renderLists.dispose();
        this.renderer.dispose();
    }

    private startRendering(): void {
        if (!this.active || this.disposed || this.frameId !== null) return;
        this.lastFrame = performance.now();
        this.frameId = requestAnimationFrame(this.animate);
    }

    private readonly animate = (now: number): void => {
        this.frameId = null;
        if (!this.active || this.disposed) return;
        const delta = Math.min(0.1, (now - this.lastFrame) / 1000);
        this.lastFrame = now;
        if (this.playing) this.mixer?.update(delta);
        this.controls.update();
        this.updateCameraRange();
        this.renderer.render(this.scene, this.camera);
        this.frameId = requestAnimationFrame(this.animate);
    };

    private resize(): void {
        if (this.disposed) return;
        const width = Math.max(1, this.viewport.clientWidth);
        const height = Math.max(1, this.viewport.clientHeight);
        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
    }

    private applyWireframe(enabled: boolean): void {
        this.loaded?.root.traverse(object => {
            if (!(object instanceof THREE.Mesh)) return;
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const material of materials) if ("wireframe" in material) material.wireframe = enabled;
        });
    }

    private updateCameraRange(): void {
        if (!this.controls || this.sceneRadius <= 0) return;
        const distance = this.camera.position.distanceTo(this.controls.target);
        const near = Math.max(this.sceneRadius / 1000,
                              (distance - this.sceneRadius) * 0.5);
        const far = Math.max(near * 10, distance + this.sceneRadius * 2);
        if (Math.abs(this.camera.near - near) < near * 0.01
            && Math.abs(this.camera.far - far) < far * 0.01) return;
        this.camera.near = near;
        this.camera.far = far;
        this.camera.updateProjectionMatrix();
    }
}
