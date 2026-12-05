/**
 * <frame-3d>: an interactive 3D model of the acrylic video frame, built from
 * primitives with three.js (loaded on demand from a CDN as an ES module).
 * Real dimensions in mm: 157 x 222 x 24 acrylic block, 116 x 179 white mat,
 * 88 x 154 screen, four chrome standoffs; back with speaker grilles, three
 * buttons and a USB-C port.
 * Free 360-degree rotation in any direction: drag (mouse/touch, trackball
 * style, with inertia), arrow keys when focused, Front/Side/Back to snap, slow
 * auto-rotation when idle (off for reduced motion). If WebGL or the module
 * fails, the fallback <img> stays visible.
 * Attributes: data-three-url, data-screen (image URL), data-crop "x0,y0,x1,y1",
 * data-screen-video (optional looping video shown on the screen, muted).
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
        return;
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

      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new THREE.Scene();
      room.add(new THREE.Mesh(new THREE.BoxGeometry(2000, 2000, 2000), new THREE.MeshBasicMaterial({ color: 0x8a8a8a, side: THREE.BackSide })));
      const panel = (w, h, x, y, z, ry, c) => {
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
      // Clear acrylic: a thin transparent shell plus light edges, which reads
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

      // Screen. Shows the product photo by default (cropped to the screen
      // area) or the visitor's own photo/video from "Try it" (cover-fitted).
      const SCREEN_ASPECT = 88 / 154;
      const screenMat = new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(88, 154), screenMat);
      screen.position.z = 6.05;
      let defaultTex = null, defaultVideo = null, userTex = null, userVideo = null, userUrl = null;
      const showTexture = (tex) => {
        screenMat.map = tex;
        screenMat.color.set(0xffffff);
        screenMat.needsUpdate = true;
      };
      const fitCover = (tex, w, h) => {
        const a = w / h;
        tex.repeat.set(1, 1);
        tex.offset.set(0, 0);
        if (a > SCREEN_ASPECT) {
          tex.repeat.x = SCREEN_ASPECT / a;
          tex.offset.x = (1 - tex.repeat.x) / 2;
        } else {
          tex.repeat.y = a / SCREEN_ASPECT;
          tex.offset.y = (1 - tex.repeat.y) / 2;
        }
      };
      const screenVideoUrl = this.dataset.screenVideo;
      if (screenVideoUrl) {
        const v = document.createElement('video');
        v.crossOrigin = 'anonymous';
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
        v.setAttribute('muted', '');
        v.preload = 'auto';
        v.src = screenVideoUrl;
        v.addEventListener('loadeddata', () => {
          const tex = new THREE.VideoTexture(v);
          tex.colorSpace = THREE.SRGBColorSpace;
          fitCover(tex, v.videoWidth || 9, v.videoHeight || 16);
          defaultTex = tex;
          defaultVideo = v;
          if (!userTex) showTexture(tex);
          const sound = this.querySelector('[data-try-sound]');
          if (sound && !userTex) sound.hidden = false;
        }, { once: true });
        v.play().catch(() => {});
      }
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
          if (defaultVideo) return;
          defaultTex = tex;
          if (!userTex) showTexture(tex);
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

      // Free 360-degree rotation (trackball style) with inertia.
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, -0.55, 0));
      const axisX = new THREE.Vector3(1, 0, 0), axisY = new THREE.Vector3(0, 1, 0);
      const tmp = new THREE.Quaternion();
      const rotateBy = (ax, ay) => {
        tmp.setFromAxisAngle(axisY, ay); q.premultiply(tmp);
        tmp.setFromAxisAngle(axisX, ax); q.premultiply(tmp);
      };
      let velX = 0, velY = 0, targetQ = null, dragging = false, lastX = 0, lastY = 0;
      let idleSince = performance.now();
      const viewQ = (y) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, y, 0));
      const setTarget = (tq) => { targetQ = tq; velX = velY = 0; idleSince = performance.now(); };
      if (!reduce) setTarget(viewQ(0));
      frame.quaternion.copy(q);

      const onDown = (e) => {
        dragging = true; targetQ = null; velX = velY = 0;
        lastX = e.clientX; lastY = e.clientY;
        stage.setPointerCapture?.(e.pointerId);
        this.classList.add('is-dragging');
      };
      const onMove = (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        velY = dx * 0.011; velX = dy * 0.011;
        rotateBy(velX, velY);
        idleSince = performance.now();
      };
      const onUp = () => {
        dragging = false;
        this.classList.remove('is-dragging');
        idleSince = performance.now();
      };
      const step = Math.PI / 4;
      const onKey = (e) => {
        const turn = { ArrowLeft: [0, -step], ArrowRight: [0, step], ArrowUp: [-step, 0], ArrowDown: [step, 0] }[e.key];
        if (!turn) return;
        e.preventDefault();
        const t = (targetQ || q).clone();
        tmp.setFromAxisAngle(axisY, turn[1]); t.premultiply(tmp);
        tmp.setFromAxisAngle(axisX, turn[0]); t.premultiply(tmp);
        setTarget(t);
      };
      stage.addEventListener('pointerdown', onDown);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      stage.addEventListener('keydown', onKey);
      const views = { front: 0, side: Math.PI / 2, back: Math.PI };
      const viewButtons = [...this.querySelectorAll('[data-view]')];
      const onView = (e) => {
        const v = e.currentTarget.dataset.view;
        if (v in views) setTarget(viewQ(views[v]));
        for (const b of viewButtons) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      };
      for (const b of viewButtons) b.addEventListener('click', onView);

      // "Try it with your photo or video": everything stays on the device.
      const tryInput = this.querySelector('[data-try-input]');
      const trySound = this.querySelector('[data-try-sound]');
      const tryReset = this.querySelector('[data-try-reset]');
      const tryStatus = this.querySelector('[data-try-status]');
      const say = (text) => { if (tryStatus && text) tryStatus.textContent = text; };
      const clearUser = () => {
        if (userVideo) { userVideo.pause(); userVideo.removeAttribute('src'); userVideo.load(); userVideo = null; }
        if (userTex) { userTex.dispose(); userTex = null; }
        if (userUrl) { URL.revokeObjectURL(userUrl); userUrl = null; }
        if (trySound) trySound.hidden = true;
      };
      const pauseDefault = () => { if (defaultVideo) { defaultVideo.muted = true; defaultVideo.pause(); } };
      const useUserTexture = (tex, w, h) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        fitCover(tex, w, h);
        userTex = tex;
        showTexture(tex);
        setTarget(viewQ(0));
        for (const b of viewButtons) b.setAttribute('aria-pressed', String(b.dataset.view === 'front'));
        if (tryReset) tryReset.hidden = false;
      };
      const onFile = () => {
        const file = tryInput.files && tryInput.files[0];
        if (!file) return;
        clearUser();
        pauseDefault();
        userUrl = URL.createObjectURL(file);
        if (file.type.startsWith('video/')) {
          const v = document.createElement('video');
          v.src = userUrl;
          v.loop = true;
          v.playsInline = true;
          v.setAttribute('playsinline', '');
          userVideo = v;
          v.addEventListener('loadeddata', () => {
            if (userVideo !== v) return;
            useUserTexture(new THREE.VideoTexture(v), v.videoWidth || 9, v.videoHeight || 16);
            say(tryStatus?.dataset.videoMsg);
          }, { once: true });
          v.play().catch(() => {
            v.muted = true;
            v.play().catch(() => {});
            if (trySound) trySound.hidden = false;
          });
        } else if (file.type.startsWith('image/')) {
          const img = new Image();
          img.onload = () => {
            const tex = new THREE.Texture(img);
            tex.needsUpdate = true;
            useUserTexture(tex, img.naturalWidth, img.naturalHeight);
            say(tryStatus?.dataset.photoMsg);
          };
          img.onerror = () => say(tryStatus?.dataset.errorMsg);
          img.src = userUrl;
        } else {
          say(tryStatus?.dataset.errorMsg);
        }
        tryInput.value = '';
      };
      const onSound = () => {
        const v = userVideo || (!userTex && defaultVideo);
        if (!v) return;
        v.muted = false;
        v.play().catch(() => {});
        trySound.hidden = true;
      };
      const onReset = () => {
        clearUser();
        if (defaultTex) showTexture(defaultTex);
        if (defaultVideo) {
          defaultVideo.play().catch(() => {});
          if (trySound) trySound.hidden = !defaultVideo.muted;
        }
        tryReset.hidden = true;
        say(tryStatus?.dataset.defaultMsg);
      };
      tryInput?.addEventListener('change', onFile);
      trySound?.addEventListener('click', onSound);
      tryReset?.addEventListener('click', onReset);

      const resize = () => {
        const w = stage.clientWidth, h = stage.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.position.z = w / h < 0.8 ? 640 / Math.max(w / h, 0.55) * 0.8 : 640;
        camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(stage);
      resize();

      const tick = (now) => {
        this.#raf = 0;
        if (!this.#visible) return;
        if (targetQ) {
          q.slerp(targetQ, 0.1);
          if (q.angleTo(targetQ) < 0.002) { q.copy(targetQ); targetQ = null; }
        } else if (!dragging) {
          velX *= 0.94; velY *= 0.94;
          rotateBy(velX, velY);
          if (!reduce && now - idleSince > 2500) rotateBy(0, 0.0045);
        }
        frame.quaternion.copy(q);
        renderer.render(scene, camera);
        if (!this.classList.contains('is-ready')) this.classList.add('is-ready');
        this.#raf = requestAnimationFrame(tick);
      };
      const io = new IntersectionObserver(([entry]) => {
        this.#visible = entry.isIntersecting;
        if (this.#visible && !this.#raf) this.#raf = requestAnimationFrame(tick);
        const v = userVideo || (!userTex && defaultVideo);
        if (v) { if (this.#visible) v.play().catch(() => {}); else v.pause(); }
      });
      io.observe(this);

      this.#cleanup.push(
        () => ro.disconnect(),
        () => io.disconnect(),
        () => window.removeEventListener('pointermove', onMove),
        () => window.removeEventListener('pointerup', onUp),
        () => { for (const b of viewButtons) b.removeEventListener('click', onView); },
        () => {
          clearUser();
          pauseDefault();
          tryInput?.removeEventListener('change', onFile);
          trySound?.removeEventListener('click', onSound);
          tryReset?.removeEventListener('click', onReset);
        },
        () => { renderer.dispose(); pmrem.dispose(); renderer.domElement.remove(); this.classList.remove('is-ready'); }
      );
    }
  }

  customElements.define('frame-3d', Frame3D);
}
