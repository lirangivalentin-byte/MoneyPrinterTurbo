/**
 * <frame-story>: Apple-style pinned scroll story. The 3D acrylic frame stays
 * in view while the page scrolls; each step turns it to a new angle and draws
 * a callout (dot + leader line + label) to the part it describes. Step 0 can
 * show dimension lines instead of a dot.
 * Markup: <frame-story data-three-url data-screen data-crop data-screen-video>
 *   <div data-fs-stage></div>
 *   <ol><li data-fs-step data-view="front" data-anchor="screen">…</li>…</ol>
 * Without WebGL the steps stay as a readable list beside the fallback image.
 */
if (!customElements.get('frame-story')) {
  const W = 157, H = 222, D = 24, R = 14;
  const VIEWS = {
    front: [0.05, 0],
    three_quarter: [0.12, -0.62],
    side: [0.06, -Math.PI / 2 + 0.32],
    corner: [0.32, -0.42],
    back: [0.06, Math.PI],
    back_low: [-0.32, Math.PI + 0.28],
    front_tilt: [0.18, 0.35],
  };
  const ANCHORS = {
    top: [0, H / 2, D / 2],
    screen: [22, 30, 6.2],
    side: [W / 2 + 1, 30, 0],
    standoff: [65, 99, D / 2 + 4],
    speakers: [37, -10, -6.4],
    buttons: [14.2, -64, -8],
    usb: [-27.6, -64, -7],
    battery: [0, 25, -6.4],
    mat: [-50, -70, 6.1],
  };
  const smooth = (t) => t * t * (3 - 2 * t);

  class FrameStory extends HTMLElement {
    #raf = 0;
    #cleanup = [];

    async connectedCallback() {
      const stage = this.querySelector('[data-fs-stage]');
      if (!stage) return;
      let THREE;
      try { THREE = await import(this.dataset.threeUrl); } catch (e) { return; }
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
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const steps = [...this.querySelectorAll('[data-fs-step]')];
      if (!steps.length) return;

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.LinearToneMapping;
      renderer.domElement.className = 'fs__canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      stage.prepend(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(30, 1, 10, 4000);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new THREE.Scene();
      room.add(new THREE.Mesh(new THREE.BoxGeometry(2000, 2000, 2000), new THREE.MeshBasicMaterial({ color: 0x8a8a8a, side: THREE.BackSide })));
      const panel = (w, h, x, y, z, ry, c) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
        m.position.set(x, y, z); m.rotation.y = ry; room.add(m);
      };
      panel(900, 500, 0, 600, 900, Math.PI, 0xffffff);
      panel(500, 900, -950, 100, 0, Math.PI / 2, 0xfff1e0);
      panel(500, 900, 950, 100, 0, -Math.PI / 2, 0xe6f0ff);
      scene.environment = pmrem.fromScene(room, 0.04).texture;
      const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(300, 500, 600);
      const fill = new THREE.DirectionalLight(0xfff4e8, 0.7); fill.position.set(-500, 100, 300);
      const rim = new THREE.DirectionalLight(0xffffff, 0.8); rim.position.set(0, 300, -600);
      scene.add(key, fill, rim, new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 0.9));

      // Model (same proportions as <frame-3d>).
      const frame = new THREE.Group();
      scene.add(frame);
      const shape = new THREE.Shape();
      const hw = W / 2, hh = H / 2;
      shape.moveTo(-hw + R, -hh); shape.lineTo(hw - R, -hh); shape.quadraticCurveTo(hw, -hh, hw, -hh + R);
      shape.lineTo(hw, hh - R); shape.quadraticCurveTo(hw, hh, hw - R, hh); shape.lineTo(-hw + R, hh);
      shape.quadraticCurveTo(-hw, hh, -hw, hh - R); shape.lineTo(-hw, -hh + R); shape.quadraticCurveTo(-hw, -hh, -hw + R, -hh);
      const bevel = 2;
      const acrylicGeo = new THREE.ExtrudeGeometry(shape, { depth: D - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
      acrylicGeo.translate(0, 0, -(D - bevel * 2) / 2);
      const acrylic = new THREE.Mesh(acrylicGeo, new THREE.MeshPhysicalMaterial({
        color: 0xf2fbfc, roughness: 0.03, transparent: true, opacity: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6, depthWrite: false,
      }));
      acrylic.renderOrder = 2;
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(acrylicGeo, 30), new THREE.LineBasicMaterial({ color: 0xaab8bd, transparent: true, opacity: 0.7 }));
      edges.renderOrder = 3;
      const mat = new THREE.Mesh(new THREE.BoxGeometry(116, 179, 4), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x4a4a48, roughness: 0.55 }));
      mat.position.z = 4;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(110, 160, 7), new THREE.MeshStandardMaterial({ color: 0xeeeeec, roughness: 0.5 }));
      housing.position.z = -2.5;
      const SCREEN_ASPECT = 88 / 154;
      const screenMat = new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(88, 154), screenMat);
      screen.position.z = 6.05;
      let hasVideo = false, video = null;
      const show = (tex) => { screenMat.map = tex; screenMat.color.set(0xffffff); screenMat.needsUpdate = true; };
      if (this.dataset.screenVideo) {
        const v = document.createElement('video');
        Object.assign(v, { crossOrigin: 'anonymous', muted: true, loop: true, playsInline: true, preload: 'auto', src: this.dataset.screenVideo });
        v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
        v.addEventListener('loadeddata', () => {
          const tex = new THREE.VideoTexture(v);
          tex.colorSpace = THREE.SRGBColorSpace;
          const a = (v.videoWidth || 9) / (v.videoHeight || 16);
          if (a > SCREEN_ASPECT) { tex.repeat.x = SCREEN_ASPECT / a; tex.offset.x = (1 - tex.repeat.x) / 2; }
          else { tex.repeat.y = a / SCREEN_ASPECT; tex.offset.y = (1 - tex.repeat.y) / 2; }
          hasVideo = true; video = v; show(tex);
        }, { once: true });
        v.play().catch(() => {});
      }
      if (this.dataset.screen) {
        new THREE.TextureLoader().setCrossOrigin('anonymous').load(this.dataset.screen, (tex) => {
          if (hasVideo) return;
          tex.colorSpace = THREE.SRGBColorSpace;
          const c = (this.dataset.crop || '').split(',').map(Number);
          if (c.length === 4 && c.every(Number.isFinite)) { tex.repeat.set(c[2] - c[0], c[3] - c[1]); tex.offset.set(c[0], 1 - c[3]); }
          show(tex);
        });
      }
      const dark = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.4 });
      const backZ = -6.1;
      const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.9, 10), dark, 64);
      const m4 = new THREE.Matrix4();
      let n = 0;
      for (const sx of [-37, 37]) for (let c = 0; c < 4; c++) for (let r = 0; r < 8; r++) {
        m4.makeRotationY(Math.PI); m4.setPosition(sx + (c - 1.5) * 3.2, -10 + (r - 3.5) * 3.2, backZ); dots.setMatrixAt(n++, m4);
      }
      const parts = new THREE.Group();
      for (const bx of [28.7, 14.2, -0.3]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 2.4, 24), dark);
        b.rotation.x = Math.PI / 2; b.position.set(bx, -64, backZ - 0.6); parts.add(b);
      }
      const usb = new THREE.Mesh(new THREE.BoxGeometry(9, 3.4, 1.2), dark);
      usb.position.set(-27.6, -64, backZ - 0.2); parts.add(usb);
      const chrome = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, metalness: 0.6, roughness: 0.2, envMapIntensity: 1.6 });
      for (const sx of [-65, 65]) for (const sy of [-99, 99]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, D + 3, 24), chrome);
        post.rotation.x = Math.PI / 2; post.position.set(sx, sy, 0);
        const capF = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 4, 28), chrome);
        capF.rotation.x = Math.PI / 2; capF.position.set(sx, sy, D / 2 + 2);
        const capB = capF.clone(); capB.position.z = -D / 2 - 1.6;
        frame.add(post, capF, capB);
      }
      frame.add(mat, housing, screen, dots, parts, acrylic, edges);

      // Step data.
      const quatOf = (name) => {
        const [x, y] = VIEWS[name] || VIEWS.front;
        return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, 0));
      };
      const data = steps.map((el) => ({
        el,
        q: quatOf(el.dataset.view),
        anchor: el.dataset.anchor === 'dims' ? 'dims' : new THREE.Vector3(...(ANCHORS[el.dataset.anchor] || ANCHORS.screen)),
      }));

      // Overlay: SVG for the leader line / dimension lines.
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'fs__lines');
      svg.setAttribute('aria-hidden', 'true');
      const mk = (tag, cls) => { const e = document.createElementNS(NS, tag); e.setAttribute('class', cls); svg.append(e); return e; };
      const lead = mk('line', 'fs__lead');
      const dot = mk('circle', 'fs__dot'); dot.setAttribute('r', '6');
      const ring = mk('circle', 'fs__ring'); ring.setAttribute('r', '6');
      const dimH = mk('line', 'fs__dim'), dimW = mk('line', 'fs__dim');
      const capsH = [mk('line', 'fs__dim'), mk('line', 'fs__dim')];
      const capsW = [mk('line', 'fs__dim'), mk('line', 'fs__dim')];
      const dimHText = mk('text', 'fs__dim-text'), dimWText = mk('text', 'fs__dim-text');
      dimHText.textContent = this.dataset.dimH || '8.7 in';
      dimWText.textContent = this.dataset.dimW || '6.1 in';
      stage.append(svg);
      this.classList.add('is-3d');

      const v3 = new THREE.Vector3();
      let sw = 1, sh = 1, mobile = false;
      const project = (vec) => {
        v3.copy(vec).applyQuaternion(frame.quaternion).add(frame.position).project(camera);
        return [(v3.x + 1) / 2 * sw, (1 - v3.y) / 2 * sh];
      };
      const set = (el, attrs) => { for (const k in attrs) el.setAttribute(k, attrs[k]); };

      const resize = () => {
        sw = stage.clientWidth; sh = stage.clientHeight;
        if (!sw || !sh) return;
        mobile = sw < 750;
        renderer.setSize(sw, sh, false);
        svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
        camera.aspect = sw / sh;
        // Fit the frame's height into ~62% of the stage (upper part on phones).
        const fitH = mobile ? 0.5 : 0.66;
        const dist = (H / fitH) / 2 / Math.tan((camera.fov * Math.PI) / 360);
        const distW = camera.aspect < 0.9 ? (W * 2.1 / camera.aspect) / 2 / Math.tan((camera.fov * Math.PI) / 360) : 0;
        camera.position.set(0, 0, Math.max(dist, distW));
        frame.position.y = mobile ? H * 0.28 : 0;
        if (mobile) frame.position.x = 0;
        camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(stage);
      resize();

      // Scroll progress across the tall track.
      const track = this.querySelector('[data-fs-track]') || this;
      let progress = 0, shown = 0;
      const readScroll = () => {
        const r = track.getBoundingClientRect();
        const total = r.height - innerHeight;
        const t = total > 0 ? Math.min(Math.max(-r.top / total, 0), 1) : 0;
        progress = t * (data.length - 1);
      };
      const q = new THREE.Quaternion().copy(data[0].q);
      const qa = new THREE.Quaternion();
      let active = -1, chimed = -1;
      const bar = this.querySelector('[data-fs-bar]');

      // Optional sound: a soft chime when a callout appears. Off until the
      // visitor turns it on (browsers block audio without a tap anyway).
      const soundBtn = this.querySelector('[data-fs-sound]');
      let audio = null, soundOn = false;
      const chime = (k) => {
        if (!soundOn || !audio) return;
        const t = audio.currentTime;
        const base = 660 * Math.pow(2, (k % 5) / 12);
        for (const [mult, vol] of [[1, 0.09], [2, 0.03]]) {
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(base * mult, t);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(vol, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
          o.connect(g).connect(audio.destination);
          o.start(t); o.stop(t + 0.5);
        }
      };
      const onSound = () => {
        soundOn = !soundOn;
        if (soundOn && !audio) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) audio = new AC();
        }
        audio?.resume?.();
        soundBtn.setAttribute('aria-pressed', String(soundOn));
        if (soundOn) chime(active);
      };
      if (soundBtn) {
        soundBtn.hidden = false;
        soundBtn.addEventListener('click', onSound);
        this.#cleanup.push(() => { soundBtn.removeEventListener('click', onSound); audio?.close?.(); });
      }

      const tick = () => {
        this.#raf = requestAnimationFrame(tick);
        readScroll();
        shown += (progress - shown) * (reduce ? 1 : 0.14);
        const i = Math.min(Math.floor(shown), data.length - 2);
        const f = data.length > 1 ? smooth(Math.min(Math.max(shown - i, 0), 1)) : 0;
        if (data.length > 1) qa.copy(data[i].q).slerp(data[i + 1].q, f); else qa.copy(data[0].q);
        q.copy(qa);
        frame.quaternion.copy(q);
        // On wide screens slide the frame away from the active label.
        if (!mobile) {
          const side = steps[Math.round(shown)]?.dataset.side;
          const tx = side === 'right' ? -W * 0.42 : side === 'left' ? W * 0.42 : 0;
          frame.position.x += (tx - frame.position.x) * (reduce ? 1 : 0.08);
        }
        renderer.render(scene, camera);
        if (!this.classList.contains('is-ready')) this.classList.add('is-ready');

        const idx = Math.round(shown);
        const near = Math.abs(shown - idx) < 0.32;
        if (idx !== active) {
          active = idx;
          steps.forEach((s, k) => s.classList.toggle('is-active', k === idx));
          if (bar) bar.style.setProperty('--fs-p', String(idx / Math.max(data.length - 1, 1)));
        }
        this.classList.toggle('is-settled', near);
        if (near && idx !== chimed) { chimed = idx; chime(idx); }
        const step = data[idx];
        const isDims = step.anchor === 'dims';
        svg.classList.toggle('is-dims', isDims && near);
        svg.classList.toggle('is-point', !isDims && near);
        if (isDims) {
          const gap = 26;
          const [tx, ty] = project(new THREE.Vector3(-W / 2 - gap, H / 2, 0));
          const [bx, by] = project(new THREE.Vector3(-W / 2 - gap, -H / 2, 0));
          const [lx, ly] = project(new THREE.Vector3(-W / 2, -H / 2 - gap, 0));
          const [rx, ry] = project(new THREE.Vector3(W / 2, -H / 2 - gap, 0));
          set(dimH, { x1: tx, y1: ty, x2: bx, y2: by });
          set(dimW, { x1: lx, y1: ly, x2: rx, y2: ry });
          set(capsH[0], { x1: tx - 8, y1: ty, x2: tx + 8, y2: ty }); set(capsH[1], { x1: bx - 8, y1: by, x2: bx + 8, y2: by });
          set(capsW[0], { x1: lx, y1: ly - 8, x2: lx, y2: ly + 8 }); set(capsW[1], { x1: rx, y1: ry - 8, x2: rx, y2: ry + 8 });
          set(dimHText, { x: tx - 12, y: (ty + by) / 2, 'text-anchor': 'end' });
          set(dimWText, { x: (lx + rx) / 2, y: ly + 26 });
          dimWText.setAttribute('text-anchor', 'middle');
        } else {
          const [ax, ay] = project(step.anchor);
          set(dot, { cx: ax, cy: ay }); set(ring, { cx: ax, cy: ay });
          const label = step.el;
          const lr = label.getBoundingClientRect(), sr = stage.getBoundingClientRect();
          let ex, ey;
          if (mobile) {
            ex = Math.min(Math.max(ax, lr.left - sr.left + 24), lr.right - sr.left - 24);
            ey = lr.top - sr.top - 8;
          } else {
            const right = lr.left - sr.left > sw / 2;
            ex = right ? lr.left - sr.left - 12 : lr.right - sr.left + 12;
            ey = Math.min(Math.max(ay, lr.top - sr.top + 20), lr.bottom - sr.top - 20);
          }
          set(lead, { x1: ax, y1: ay, x2: ex, y2: ey });
        }
      };

      const io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) {
          if (!this.#raf) this.#raf = requestAnimationFrame(tick);
          video?.play().catch(() => {});
        } else {
          cancelAnimationFrame(this.#raf); this.#raf = 0;
          video?.pause();
        }
      });
      io.observe(track);

      this.#cleanup.push(
        () => ro.disconnect(),
        () => io.disconnect(),
        () => { if (video) { video.pause(); video.removeAttribute('src'); video.load(); } },
        () => { renderer.dispose(); pmrem.dispose(); renderer.domElement.remove(); svg.remove(); this.classList.remove('is-ready', 'is-3d'); }
      );
    }
  }

  customElements.define('frame-story', FrameStory);
}
