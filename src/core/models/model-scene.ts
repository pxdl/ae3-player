import * as THREE from "three";
import {
    decodeI3dAnimation,
    decodeI3dCollision,
    decodeI3dModel,
    decodeTim2,
    memberBytes,
    type DecodedAnimation,
    type DecodedCollision,
    type DecodedMaterialState,
    type DecodedModel,
    type ModelAsset,
} from "../../vendor/extract/index.ts";
import {
    isTim2Member,
    modelAssetStem,
    modelMemberStem,
    type ModelPackage,
    type ModelStore,
} from "./models.ts";

/** The decoded scene and the source data used to present it. */
export interface LoadedScene {
    root: THREE.Group;
    clips: THREE.AnimationClip[];
    clipAssets: ModelAsset[];
    model: DecodedModel | null;
    collision: DecodedCollision | null;
    animation: DecodedAnimation | null;
    textureNames: string[];
    association: string | null;
}

/** Thrown when a selection continuation is no longer current. */
export class StaleModelLoadError extends Error {
    constructor() {
        super("model selection became stale");
        this.name = "StaleModelLoadError";
    }
}

const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const GS_ALPHA_TEST = [1, 0, 1, 4, 7, 2, 3, 6, 5] as const;
const disposedScenes = new WeakSet<LoadedScene>();
const disposedRoots = new WeakSet<THREE.Object3D>();

type ModelMaterial = THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;

function modelScore(animation: DecodedAnimation, boneNames: readonly string[]): number {
    const rotationTracks = animation.tracks.filter(track =>
        track.times.length > 0 && track.rotations.length === track.times.length * 4);
    if (rotationTracks.length === 0 || boneNames.length === 0) return 0;
    const bones = new Set(boneNames);
    const hits = rotationTracks.filter(track => bones.has(track.name)).length;
    const trackCoverage = hits / rotationTracks.length;
    const boneCoverage = hits / boneNames.length;
    return trackCoverage >= 0.75 && boneCoverage >= 0.5
        ? trackCoverage * 2 + boneCoverage : 0;
}

function commonPrefixLength(left: string, right: string): number {
    let length = 0;
    while (length < left.length && length < right.length
           && left[length] === right[length]) length++;
    return length;
}

function matrixFrom(values: Float32Array, offset = 0): THREE.Matrix4 {
    return new THREE.Matrix4().fromArray(values, offset);
}

function clipFrom(animation: DecodedAnimation, name: string,
                  boneNames: ReadonlySet<string>): THREE.AnimationClip {
    const tracks = animation.tracks
        .filter(track => boneNames.has(track.name) && track.times.length > 0
            && track.rotations.length === track.times.length * 4)
        .map(track => new THREE.QuaternionKeyframeTrack(
            `${track.name}.quaternion`, track.times, track.rotations,
            THREE.InterpolateLinear,
        ));
    return new THREE.AnimationClip(name, animation.duration, tracks);
}

function textureFor(packageData: ModelPackage | null, name: string): THREE.DataTexture | null {
    if (!packageData || !name) return null;
    const normalized = name.toLowerCase();
    const member = packageData.members.find(candidate =>
        modelMemberStem(candidate) === normalized && isTim2Member(packageData.data, candidate));
    if (!member) return null;
    const image = decodeTim2(memberBytes(packageData.data, member), 0);
    const texture = new THREE.DataTexture(
        new Uint8Array(image.rgba.buffer, image.rgba.byteOffset, image.rgba.byteLength),
        image.width, image.height,
        THREE.RGBAFormat, THREE.UnsignedByteType,
    );
    texture.name = name;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    return texture;
}

function applyBlendState(material: ModelMaterial, mode: number): void {
    const modes: Record<number, [THREE.BlendingEquation, THREE.BlendingDstFactor]> = {
        0x10: [THREE.AddEquation, THREE.OneMinusSrcAlphaFactor],
        0x11: [THREE.AddEquation, THREE.OneFactor],
        0x12: [THREE.ReverseSubtractEquation, THREE.OneFactor],
        0x20: [THREE.AddEquation, THREE.OneMinusDstAlphaFactor],
        0x21: [THREE.AddEquation, THREE.OneFactor],
        0x22: [THREE.ReverseSubtractEquation, THREE.OneFactor],
    };
    const decoded = modes[mode];
    if (!decoded) return;
    material.transparent = true;
    material.blending = THREE.CustomBlending;
    material.blendEquation = decoded[0];
    material.blendSrc = mode >= 0x20 ? THREE.DstAlphaFactor : THREE.SrcAlphaFactor;
    material.blendDst = decoded[1];
}

function alphaTestFor(state: DecodedMaterialState): number {
    const test = GS_ALPHA_TEST[state.alphaTestMode] ?? 1;
    if (test === 6) return state.alphaReference;
    if (test === 5) return Math.max(0, state.alphaReference - 1 / 255);
    return 0;
}

function writesDepth(state: DecodedMaterialState): boolean {
    const test = state.alphaTestMode === 0 ? 1 : (GS_ALPHA_TEST[state.alphaTestMode] ?? 1);
    if (test !== 0) return true;
    return state.alphaFailMode === 0x0f;
}

function materialFor(state: DecodedMaterialState, packageData: ModelPackage | null,
                     textureNames: string[], lit: boolean): ModelMaterial {
    const map = textureFor(packageData, state.name);
    if (map) textureNames.push(state.name);
    const options = {
        name: state.name || "unnamed",
        color: 0xffffff,
        vertexColors: true,
        map,
        side: THREE.FrontSide,
        alphaTest: alphaTestFor(state),
        depthWrite: writesDepth(state),
    };
    const material = lit
        ? new THREE.MeshLambertMaterial(options)
        : new THREE.MeshBasicMaterial(options);
    applyBlendState(material, state.alphaBlendMode);
    material.userData.ae3MaterialState = state;
    return material;
}

function buildModel(decoded: DecodedModel, packageData: ModelPackage | null): {
    root: THREE.Group;
    textureNames: string[];
} {
    const root = new THREE.Group();
    root.name = "I3D_MODEL";
    const bones = decoded.bones.map(source => {
        const bone = new THREE.Bone();
        bone.name = source.name;
        return bone;
    });
    for (let index = 0; index < bones.length; index++) {
        const source = decoded.bones[index]!;
        const world = matrixFrom(source.worldMatrix);
        const local = source.parent >= 0
            ? matrixFrom(decoded.bones[source.parent]!.worldMatrix).invert().multiply(world)
            : world;
        local.decompose(bones[index]!.position, bones[index]!.quaternion, bones[index]!.scale);
        if (source.parent >= 0) bones[source.parent]!.add(bones[index]!);
        else root.add(bones[index]!);
    }

    const textureNames: string[] = [];
    const materials = new Map<string, ModelMaterial>();
    for (const source of decoded.meshes) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(source.positions, 3));
        // Keep all four authored lanes, including overbright RGB. Three's native
        // vertex-alpha path multiplies texture alpha without changing the GS blend selector.
        geometry.setAttribute("color", new THREE.BufferAttribute(source.vertexFactors, 4));
        geometry.setAttribute("uv", new THREE.BufferAttribute(source.uvs, 2));
        geometry.setIndex(new THREE.BufferAttribute(source.indices, 1));
        const state = decoded.materialStates[source.materialIndex] ?? {
            name: source.material, alphaBlendMode: 0, alphaFailMode: 0,
            alphaTestMode: 0, alphaReference: 0, depthTestMode: 0,
            destinationAlphaMode: 0, alphaTestOverride: false,
            lightingMode: 0, ambientEnabled: false,
        };
        const lit = source.normals.length === source.positions.length && state.lightingMode !== 0;
        if (lit) geometry.setAttribute("normal", new THREE.BufferAttribute(source.normals, 3));
        const materialKey = `${lit ? "lit" : "unlit"}\0${source.materialIndex}`;
        const material = materials.get(materialKey)
            ?? materialFor(state, packageData, textureNames, lit);
        materials.set(materialKey, material);
        if (source.jointBones.length === 0) {
            const mesh = new THREE.Mesh(geometry, material);
            mesh.name = source.name;
            root.add(mesh);
            continue;
        }
        geometry.setAttribute("skinIndex", new THREE.BufferAttribute(source.skinIndices, 4));
        geometry.setAttribute("skinWeight", new THREE.BufferAttribute(source.skinWeights, 4));
        const skeletonBones = Array.from(source.jointBones, index => bones[index]!);
        const inverses = skeletonBones.map((_, index) =>
            matrixFrom(source.inverseBindMatrices, index * 16));
        const skeleton = new THREE.Skeleton(skeletonBones, inverses);
        const mesh = new THREE.SkinnedMesh(geometry, material);
        mesh.name = source.name;
        mesh.bindMode = THREE.DetachedBindMode;
        mesh.bind(skeleton, new THREE.Matrix4());
        root.add(mesh);
    }
    root.updateMatrixWorld(true);
    return { root, textureNames: [...new Set(textureNames)] };
}

function buildCollision(decoded: DecodedCollision): THREE.Group {
    const root = new THREE.Group();
    root.name = "I3D_COLLISION";
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(decoded.positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(decoded.indices, 1));
    geometry.computeVertexNormals();
    const material = new THREE.MeshBasicMaterial({
        name: decoded.material || "collision",
        color: 0x53d8ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.46,
        wireframe: true,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "collision_mesh";
    root.add(mesh);
    return root;
}

function compatibleAnimations(asset: ModelAsset, model: DecodedModel,
                              packageData: ModelPackage | null,
                              allAssets: readonly ModelAsset[]): Array<{
    asset: ModelAsset;
    clip: THREE.AnimationClip;
}> {
    if (!packageData) return [];
    const boneNames = new Set(model.bones.map(bone => bone.name));
    const assets = allAssets.filter(candidate =>
        candidate.kind === "animation" && candidate.sourcePath === asset.sourcePath)
        .sort((left, right) => (left.memberIndex ?? -1) - (right.memberIndex ?? -1));
    const output: Array<{ asset: ModelAsset; clip: THREE.AnimationClip }> = [];
    for (const candidate of assets) {
        if (candidate.memberIndex === null) continue;
        const member = packageData.members[candidate.memberIndex];
        if (!member || member.name !== candidate.memberName) continue;
        const animation = decodeI3dAnimation(memberBytes(packageData.data, member), candidate.fileName);
        if (modelScore(animation, [...boneNames]) === 0) continue;
        output.push({
            asset: candidate,
            clip: clipFrom(animation, modelAssetStem(candidate), boneNames),
        });
    }
    return output;
}

async function findCompanionModel(store: ModelStore, asset: ModelAsset,
                                 animation: DecodedAnimation,
                                 packageData: ModelPackage | null,
                                 allAssets: readonly ModelAsset[],
                                 isCurrent: () => boolean): Promise<{
    asset: ModelAsset;
    bytes: Uint8Array;
    packageData: ModelPackage | null;
    crossPackage: boolean;
} | null> {
    let best: { asset: ModelAsset; bytes: Uint8Array; score: number } | null = null;
    if (packageData) for (const candidate of allAssets) {
        if (candidate.kind !== "model" || candidate.sourcePath !== asset.sourcePath
            || candidate.memberIndex === null) continue;
        const member = packageData.members[candidate.memberIndex];
        if (!member || member.name !== candidate.memberName) continue;
        const bytes = memberBytes(packageData.data, member);
        const score = modelScore(animation, candidate.boneNames ?? []);
        if (score > 0 && (!best || score > best.score
            || (score === best.score && candidate.memberIndex < best.asset.memberIndex!))) {
            best = { asset: candidate, bytes, score };
        }
    }
    if (best) return {
        asset: best.asset, bytes: best.bytes, packageData, crossPackage: false,
    };

    const animationName = modelAssetStem(asset).toLowerCase();
    const candidates = allAssets
        .filter(candidate => candidate.kind === "model"
            && candidate.sourcePath !== asset.sourcePath
            && modelScore(animation, candidate.boneNames ?? []) > 0)
        .map(candidate => ({
            asset: candidate,
            score: modelScore(animation, candidate.boneNames ?? []),
            prefix: commonPrefixLength(animationName,
                                       modelAssetStem(candidate).toLowerCase()),
        }))
        .sort((left, right) => right.prefix - left.prefix
            || right.score - left.score
            || COLLATOR.compare(left.asset.fileName, right.asset.fileName)
            || COLLATOR.compare(left.asset.sourcePath, right.asset.sourcePath));
    const chosen = candidates[0]?.asset;
    if (!chosen) return null;
    if (!isCurrent()) throw new StaleModelLoadError();
    const [bytes, companionPackage] = await Promise.all([
        store.read(chosen), store.package(chosen),
    ]);
    if (!isCurrent()) throw new StaleModelLoadError();
    if (!bytes)
        throw new Error("reconnect the same ISO to load the compatible model");
    return {
        asset: chosen, bytes, packageData: companionPackage, crossPackage: true,
    };
}

/** Decode and build the selected model, animation, or collision scene. */
export async function loadModelScene(store: ModelStore,
                                     allAssets: readonly ModelAsset[],
                                     asset: ModelAsset,
                                     bytes: Uint8Array,
                                     isCurrent: () => boolean): Promise<LoadedScene> {
    if (!isCurrent()) throw new StaleModelLoadError();
    const packageData = await store.package(asset);
    if (!isCurrent()) throw new StaleModelLoadError();
    if (asset.kind === "collision") {
        const collision = decodeI3dCollision(bytes, asset.fileName);
        return {
            root: buildCollision(collision), clips: [], clipAssets: [],
            model: null, collision, animation: null,
            textureNames: [], association: null,
        };
    }
    if (asset.kind === "model") {
        const model = decodeI3dModel(bytes, asset.fileName);
        const animations = compatibleAnimations(asset, model, packageData, allAssets);
        const built = buildModel(model, packageData);
        return {
            root: built.root,
            clips: animations.map(item => item.clip),
            clipAssets: animations.map(item => item.asset),
            model, collision: null, animation: null,
            textureNames: built.textureNames,
            association: animations.length > 0
                ? `${animations.length} package animation${animations.length === 1 ? "" : "s"} matched by bone name`
                : null,
        };
    }

    const animation = decodeI3dAnimation(bytes, asset.fileName);
    const companion = await findCompanionModel(
        store, asset, animation, packageData, allAssets, isCurrent,
    );
    if (!isCurrent()) throw new StaleModelLoadError();
    if (!companion) {
        return {
            root: new THREE.Group(), clips: [], clipAssets: [], model: null,
            collision: null, animation, textureNames: [],
            association: "No model with a compatible skeleton was found; source animation remains extractable.",
        };
    }
    const model = decodeI3dModel(companion.bytes, companion.asset.fileName);
    const clip = clipFrom(animation, modelAssetStem(asset), new Set(model.bones.map(bone => bone.name)));
    const built = buildModel(model, companion.packageData);
    return {
        root: built.root, clips: [clip], clipAssets: [asset], model,
        collision: null, animation, textureNames: built.textureNames,
        association: `Previewed on ${companion.asset.fileName}${companion.crossPackage
            ? ` from ${companion.asset.sourcePath}` : ""}; inferred from exact bone-track names.`,
    };
}

/** Release every GPU/CPU resource owned by a loaded scene, at most once. */
export function disposeLoadedScene(scene: LoadedScene): void {
    if (disposedScenes.has(scene)) return;
    disposedScenes.add(scene);
    if (disposedRoots.has(scene.root)) return;
    disposedRoots.add(scene.root);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const skeletons = new Set<THREE.Skeleton>();
    scene.root.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        geometries.add(object.geometry);
        if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            materials.add(material);
            if ("map" in material && material.map instanceof THREE.Texture)
                textures.add(material.map);
        }
    });
    for (const skeleton of skeletons) skeleton.dispose();
    for (const geometry of geometries) geometry.dispose();
    for (const texture of textures) texture.dispose();
    for (const material of materials) material.dispose();
}
