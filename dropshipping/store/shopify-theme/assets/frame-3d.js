/**
 * <frame-3d>: an interactive 3D model of the acrylic video frame, built from
 * primitives with three.js (loaded on demand from a CDN as an ES module).
 *
 * Dimensions are real millimetres from the product photos and spec sheet:
 * 157 x 222 x 24 mm acrylic block, 116 x 179 mm white mat, 88 x 154 mm screen,
 * four chrome standoffs, and on the back two speaker grilles, three buttons and
 * a USB-C port.
 *
 * Interaction: drag (mouse or touch) to rotate, arrow keys when focused,
 * Front / Side / Back buttons to snap, slow auto-rotation when idle.
 * Visitors who prefer reduced motion get no auto-rotation. If WebGL or the
 * module fails to load, the fallback <img> inside the element stays visible.
 *
 * Attributes:
 *   data-three-url   URL of three.module.js
 *   data-screen      URL of the image shown on the screen
 *   data-crop        "x0,y0,x1,y1" fractions of that image to show (optional)
 */
if (!customElements.get('frame-3d')) {
  const W = 157, H = 222, D = 24, R = 14;

  class Frame3D extends HTMLElement {
    #raf = 0;
    #cleanup = [];
    #visible = false;

    async connectedCallback() {
      const stage = this.querySelector('[data-stage]');
      if (!stage) return;
      let THREE;
      try {
        THREE = await import(this.dataset.threeUrl);
      } catch (e) {
        return; // keep the fallback image
      }
      const probe = document.createElement('canvas');
      if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return;
      this.#build(THREE, stage);
    }

    disconnectedCallback() {
      cancelAnimationFrame(this.#raf);
      for (const fn of this.#cleanup) fn();
      this.#cleanup = [];
    }

    #build(THREE, stage) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.LinearToneMapping;
      renderer.toneMappingExposure = 1;
      renderer.domElement.className = 'frame-3d__canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      stage.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(30, 1, 10, 4000);
      camera.position.set(0, 0, 640);

      // Soft studio environment for the chrome and the acrylic reflections.
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new THREE.Scene();
      const roomBox = new THREE.Mesh(
        new THREE.BoxGeometry(2000, 2000, 2000),
        new THREE.MeshBasicMaterial({ color: 0x8a8a8a, side: THREE.BackSide })
      );
      room.add(roomBox);
      const panel = (w, h, x, y, z, ry, c = 0xffffff) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
        m.position.set(x, y, z);
        m.rotation.y = ry;
        room.add(m);
      };
      panel(900, 500, 0, 600, 900, Math.PI, 0xffffff);
      panel(500, 900, -950, 100, 0, Math.PI / 2, 0xfff1e0);
      panel(500, 900, 950, 100, 0, -Math.PI / 2, 0xe6f0ff);
      scene.environment = pmrem.fromScene(room, 0.04).texture;

      const key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position.set(300, 500, 600);
      const fill = new THREE.DirectionalLight(0xfff4e8, 0.7);
      fill.position.set(-500, 100, 300);
      const rim = new THREE.DirectionalLight(0xffffff, 0.8);
      rim.position.set(0, 300, -600);
      scene.add(key, fill, rim, new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 0.9));

      const frame = new THREE.Group();
      scene.add(frame);

      // Acrylic block: rounded rectangle extruded with a small bevel.
      const shape = new THREE.Shape();
      const hw = W / 2, hh = H / 2;
      shape.moveTo(-hw + R, -hh);
      shape.lineTo(hw - R, -hh);
      shape.quadraticCurveTo(hw, -hh, hw, -hh + R);
      shape.lineTo(hw, hh - R);
      shape.quadraticCurveTo(hw, hh, hw - R, hh);
      shape.lineTo(-hw + R, hh);
      shape.quadraticCurveTo(-hw, hh, -hw, hh - R);
      shape.lineTo(-hw, -hh + R);
      shape.quadraticCurveTo(-hw, -hh, -hw + R, -hh);
      const bevel = 2;
      const acrylicGeo = new THREE.ExtrudeGeometry(shape, {
        depth: D - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10,
      });
      acrylicGeo.translate(0, 0, -(D - bevel * 2) / 2);
      // Clear acrylic: a thin transparent shell plus bright edges, which reads
      // as glass on every GPU (transmission is unreliable on mobile).
      const acrylic = new THREE.Mesh(acrylicGeo, new THREE.MeshPhysicalMaterial({
        color: 0xf2fbfc, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.2,
        clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6, depthWrite: false,
      }));
      acrylic.renderOrder = 2;
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(acrylicGeo, 30),
        new THREE.LineBasicMaterial({ color: 0xaab8bd, transparent: true, opacity: 0.7 })
      );
      edges.renderOrder = 3;

      // White mat (front) and electronics housing (back) sandwiched inside.
      const white = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x4a4a48, roughness: 0.55 });
      const mat = new THREE.Mesh(new THREE.BoxGeometry(116, 179, 4), white);
      mat.position.z = 4;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(110, 160, 7), new THREE.MeshStandardMaterial({ color: 0xeeeeec, roughness: 0.5 }));
      housing.position.z = -2.5;

      // Screen with the product image (cropped to the screen area).
      const screenMat = new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(88, 154), screenMat);
      screen.position.z = 6.05;
      if (this.dataset.screen) {
        new THREE.TextureLoader().setCrossOrigin('anonymous').load(this.dataset.screen, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
          const crop = (this.dataset.crop || '').split(',').map(Number);
          if (crop.length === 4 && crop.every((n) => Number.isFinite(n))) {
            const [x0, y0, x1, y1] = crop;
            tex.repeat.set(x1 - x0, y1 - y0);
            tex.offset.set(x0, 1 - y1);
          }
          screenMat.map = tex;
          screenMat.color.set(0xffffff);
          screenMat.needsUpdate = true;
        });
      }

      // Back: speaker grilles, three buttons and the USB-C port.
      const dark = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.4 });
      const backZ = -6.1;
      const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.9, 10), dark, 2 * 4 * 8);
      const m4 = new THREE.Matrix4();
      let i = 0;
      for (const sx of [-37, 37]) {
        for (let c = 0; c < 4; c++) {
          for (let r = 0; r < 8; r++) {
            m4.makeRotationY(Math.PI);
            m4.setPosition(sx + (c - 1.5) * 3.2, -10 + (r - 3.5) * 3.2, backZ);
            dots.setMatrixAt(i++, m4);
          }
        }
      }
      const buttons = new THREE.Group();
      for (const bx of [28.7, 14.2, -0.3]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 2.4, 24), dark);
        b.rotation.x = Math.PI / 2;
        b.position.set(bx, -64, backZ - 0.6);
        buttons.add(b);
      }
      const usb = new THREE.Mesh(new THREE.BoxGeometry(9, 3.4, 1.2), dark);
      usb.position.set(-27.6, -64, backZ - 0.2);
      buttons.add(usb);

      // Chrome standoffs through the acrylic.
      const chrome = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, metalness: 0.6, roughness: 0.2, envMapIntensity: 1.6 });
      for (const sx of [-65, 65]) {
        for (const sy of [-99, 99]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, D + 3, 24), chrome);
          post.rotation.x = Math.PI / 2;
          post.position.set(sx, sy, 0);
          const capF = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 4, 28), chrome);
          capF.rotation.x = Math.PI / 2;
          capF.position.set(sx, sy, D / 2 + 2);
          const capB = capF.clone();
          capB.position.z = -D / 2 - 1.6;
          frame.add(post, capF, capB);
        }
      }

      frame.add(mat, housing, screen, dots, buttons, acrylic, edges);

      // Soft contact shadow under the frame.
      const shadowTex = (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const g = c.getContext('2d');
        const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
        grd.addColorStop(0, 'rgba(0,0,0,0.35)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        return new THREE.CanvasTexture(c);
      })();
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(260, 70), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = -H / 2 - 14;
      scene.add(shadow);

      // Rotation state.
      let rotY = -0.55, rotX = 0.08, velY = 0, target = null, dragging = false, lastX = 0, lastY = 0;
      let idleSince = performance.now();
      const introStart = performance.now();
      frame.rotation.set(rotX, rotY, 0);

      const setTarget = (y) => {
        // Rotate the short way to the requested face.
        const twoPi = Math.PI * 2;
        let t = y + Math.round((rotY - y) / twoPi) * twoPi;
        target = t;
        velY = 0;
        idleSince = performance.now();
      };

      const onDown = (e) => {
        dragging = true; target = null; velY = 0;
        lastX = e.clientX; lastY = e.clientY;
        stage.setPointerCapture?.(e.pointerId);
        this.classList.add('is-dragging');
      };
      const onMove = (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        velY = dx * 0.012;
        rotY += velY;
        rotX = Math.max(-0.45, Math.min(0.45, rotX + dy * 0.006));
        idleSince = performance.now();
      };
      const onUp = () => {
        dragging = false;
        this.classList.remove('is-dragging');
        idleSince = performance.now();
      };
      const onKey = (e) => {
        if (e.key === 'ArrowLeft') { setTarget(rotY - Math.PI / 4); e.preventDefault(); }
        if (e.key === 'ArrowRight') { setTarget(rotY + Math.PI / 4); e.preventDefault(); }
      };
      stage.addEventListener('pointerdown', onDown);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      stage.addEventListener('keydown', onKey);
      const views = { front: 0, side: Math.PI / 2, back: Math.PI };
      const viewButtons = [...this.querySelectorAll('[data-view]')];
      const onView = (e) => {
        const v = e.currentTarget.dataset.view;
        if (v in views) setTarget(views[v]);
        for (const b of viewButtons) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      };
      for (const b of viewButtons) b.addEventListener('click', onView);

      const resize = () => {
        const w = stage.clientWidth, h = stage.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // Keep the whole frame in view on narrow screens.
        camera.position.z = w / h < 0.8 ? 640 / Math.max(w / h, 0.55) * 0.8 : 640;
        camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(stage);
      resize();

      const io = new IntersectionObserver(([entry]) => {
        this.#visible = entry.isIntersecting;
        if (this.#visible && !this.#raf) this.#raf = requestAnimationFrame(tick);
      });
      io.observe(this);

      const tick = (now) => {
        this.#raf = 0;
        if (!this.#visible) return;
        if (target !== null) {
          rotY += (target - rotY) * 0.12;
          rotX += (0.06 - rotX) * 0.12;
          if (Math.abs(target - rotY) < 0.002) { rotY = target; target = null; }
        } else if (!dragging) {
          velY *= 0.94;
          rotY += velY;
          if (!reduce && now - idleSince > 2500) rotY += 0.0045;
          if (!reduce && now - introStart < 1400) rotY += (0 - rotY) * 0.04;
        }
        frame.rotation.set(rotX, rotY, 0);
        renderer.render(scene, camera);
        this.#raf = requestAnimationFrame(tick);
      };
      this.classList.add('is-ready');

      this.#cleanup.push(
        () => ro.disconnect(),
        () => io.disconnect(),
        () => window.removeEventListener('pointermove', onMove),
        () => window.removeEventListener('pointerup', onUp),
        () => { for (const b of viewButtons) b.removeEventListener('click', onView); },
        () => { renderer.dispose(); pmrem.dispose(); renderer.domElement.remove(); this.classList.remove('is-ready'); }
      );
    }
  }

  customElements.define('frame-3d', Frame3D);
}
