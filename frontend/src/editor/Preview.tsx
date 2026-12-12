"use client";
// The 3D view: draws triangle meshes in print mm, z up, with orbit controls. Knows nothing of houses.
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export interface PreviewMesh { name: string; positions: Float32Array }
export interface PreviewHandle {
  /** A small JPEG of the view, for the list of houses. */
  snapshot(width?: number): string;
}

export const Preview = forwardRef<PreviewHandle, { meshes: PreviewMesh[] }>(function Preview({ meshes }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const three = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; group: THREE.Group; render(): void } | null>(null);
  const framed = useRef(false);

  useEffect(() => {
    const el = host.current!;
    // (the drawing buffer is kept so a snapshot can be read after the frame is drawn)
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(getComputedStyle(el).getPropertyValue("--stage").trim() || "#D9E0D6");
    const camera = new THREE.PerspectiveCamera(35, 1, 1, 20000);
    camera.up.set(0, 0, 1);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9488, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-300, -500, 700);
    scene.add(sun);
    const grid = new THREE.GridHelper(1000, 100, 0x9aa597, 0xbcc5b8);
    grid.rotation.x = Math.PI / 2;
    scene.add(grid);
    const group = new THREE.Group();
    scene.add(group);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    const render = () => renderer.render(scene, camera);
    controls.addEventListener("change", render);
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    three.current = { renderer, scene, camera, controls, group, render };
    resize();
    return () => { ro.disconnect(); controls.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); three.current = null; };
  }, []);

  useEffect(() => {
    const t = three.current;
    if (!t) return;
    for (const c of [...t.group.children]) { const m = c as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose(); t.group.remove(m); }
    for (const { name, positions } of meshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      g.computeVertexNormals();
      const color = name.startsWith("roof") ? 0x6b4a3f : name === "chimney" ? 0x8a3b2c : name.startsWith("window") ? 0xf4f1ea : name.startsWith("door") ? 0x3e5a4a : 0xd9d2c3;
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85 }));
      mesh.name = name;
      t.group.add(mesh);
    }
    const box = new THREE.Box3().setFromObject(t.group);
    if (!box.isEmpty() && !framed.current) {
      // Frame the model once; later changes keep the view the user chose.
      const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), r = size.length();
      t.controls.target.copy(mid);
      t.camera.position.set(mid.x - r * 0.9, mid.y - r * 1.3, mid.z + r * 0.8);
      t.controls.update();
      framed.current = true;
    }
    t.render();
  }, [meshes]);

  useImperativeHandle(ref, () => ({
    snapshot(width = 320) {
      const t = three.current;
      if (!t) return "";
      t.render();
      const src = t.renderer.domElement, c = document.createElement("canvas");
      c.width = width;
      c.height = Math.round(width * 10 / 16);
      const ctx = c.getContext("2d")!, s = Math.max(c.width / src.width, c.height / src.height);
      ctx.drawImage(src, (c.width - src.width * s) / 2, (c.height - src.height * s) / 2, src.width * s, src.height * s);
      return c.toDataURL("image/jpeg", 0.75);
    },
  }), []);

  return <div ref={host} className="ed-view" data-testid="preview" />;
});
