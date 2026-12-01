/**
 * <scroll-parallax>: animates each [data-parallax-anchor] panel inside it.
 * - The frame scales 0.7 -> 1.2 and fades 0 -> 1 over 600px of scroll
 *   (power2.out, scrubbed) from when the panel enters the viewport.
 * - The depth layer moves 20% slower than the page for a sense of depth.
 * The anchor never moves, so ScrollTrigger measures the panel's real position.
 * Requires window.gsap and window.ScrollTrigger (loaded before this file).
 * Visitors who prefer reduced motion get the static layout.
 */
if (!customElements.get('scroll-parallax')) {
  class ScrollParallax extends HTMLElement {
    /** @type {{ revert: () => void } | null} */
    #context = null;

    connectedCallback() {
      const { gsap, ScrollTrigger } = window;
      if (!gsap || !ScrollTrigger) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      gsap.registerPlugin(ScrollTrigger);
      this.#context = gsap.context(() => {
        for (const anchor of this.querySelectorAll('[data-parallax-anchor]')) {
          const depth = anchor.querySelector('[data-parallax-depth]');
          const frame = anchor.querySelector('[data-parallax-frame]');
          if (!depth || !frame) continue;

          gsap.fromTo(
            frame,
            { scale: 0.7, opacity: 0 },
            {
              scale: 1.2,
              opacity: 1,
              ease: 'power2.out',
              scrollTrigger: { trigger: anchor, start: 'top bottom', end: '+=600', scrub: true },
            }
          );

          // The page scrolls (viewport + panel height) while the panel crosses
          // the screen; shifting it down by 20% of that makes it 20% slower.
          const travel = () => (window.innerHeight + anchor.offsetHeight) * 0.2;
          gsap.fromTo(
            depth,
            { y: () => -travel() / 2 },
            {
              y: () => travel() / 2,
              ease: 'none',
              scrollTrigger: {
                trigger: anchor,
                start: 'top bottom',
                end: 'bottom top',
                scrub: true,
                invalidateOnRefresh: true,
              },
            }
          );
        }
      }, this);
    }

    disconnectedCallback() {
      this.#context?.revert();
      this.#context = null;
    }
  }

  customElements.define('scroll-parallax', ScrollParallax);
}
