// Matches the mobile breakpoint in style.css
const MOBILE_QUERY = window.matchMedia('(max-width: 700px)');

class Carousel {
  constructor(container) {
    this.container = container;
    this.currSlide = 0;
    this._maxH = Math.max(80, window.innerHeight - 100);

    const imgPaths = JSON.parse(container.dataset.imgs);
    this.captions = container.dataset.captions ? JSON.parse(container.dataset.captions) : [];
    // Optional mobile overrides, keyed by slide index:
    // data-mobile-captions='{"0": "Shorter caption"}', data-mobile-hidden='[1]'
    this.mobileCaptions = JSON.parse(container.dataset.mobileCaptions || '{}');
    this.mobileHidden = JSON.parse(container.dataset.mobileHidden || '[]');
    // Optional per-slide size multipliers, e.g. data-scales='[1, 0.8]' (desktop only)
    this.scales = container.dataset.scales ? JSON.parse(container.dataset.scales) : [];
    this.imgCap = container.dataset.cap || '1200px';
    const addTopMargin = container.dataset.topMargin === 'true';

    this.imgsWithTypes = imgPaths.map((d, i) => ({
      path: d,
      type: d.includes('mp4') || d.includes('avi') || d.includes('mov') ? 'video' : 'image',
      caption: this.captions[i] || null,
      scale: this.scales[i] || 1,
    }));

    this.render(addTopMargin);
    this.initSwipe();
    this.applyViewport();
    MOBILE_QUERY.addEventListener('change', () => this.applyViewport());
    window.addEventListener('resize', () => this.initSlideSize());
  }

  // Reactive maxH — syncs all DOM elements whenever it changes,
  // replicating Svelte's reactive `style="height: {maxH}px"`
  get maxH() {
    return this._maxH;
  }

  set maxH(val) {
    this._maxH = val;
    this._syncMaxH();
  }

  _syncMaxH() {
    if (this.slidesEl) {
      this.slidesEl.style.height = this._maxH + 'px';
    }
    if (this.slideEls) {
      this.slideEls.forEach((slide) => {
        const media = slide.querySelector('img, video');
        if (media) {
          media.style.maxHeight = this._maxH * (media.dataset.scale || 1) + 'px';
        }
      });
    }
  }

  render(addTopMargin) {
    const slider = document.createElement('div');
    slider.className = 'slider' + (addTopMargin ? ' with-top-margin' : '');
    slider.style.maxWidth = `min(98vw, ${this.imgCap})`;

    const slides = document.createElement('div');
    slides.className = 'slides';
    this.slidesEl = slides;

    // Set initial height immediately (Svelte does this reactively)
    slides.style.height = this._maxH + 'px';

    // Left nav
    const leftBtn = document.createElement('div');
    leftBtn.className = 'nav-btn left';
    leftBtn.innerHTML = '<span class="material-icons-round">arrow_left</span>';
    leftBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.prev();
    });

    // Right nav
    const rightBtn = document.createElement('div');
    rightBtn.className = 'nav-btn right';
    rightBtn.innerHTML = '<span class="material-icons-round">arrow_right</span>';
    rightBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.next();
    });

    slides.appendChild(leftBtn);
    slides.appendChild(rightBtn);

    // Slides
    this.slideEls = [];
    this.imgsWithTypes.forEach((img, i) => {
      const slideDiv = document.createElement('div');
      slideDiv.className = 'slide';

      if (img.type === 'image') {
        const imgEl = document.createElement('img');
        imgEl.dataset.scale = img.scale;
        imgEl.style.maxWidth = `calc(min(98vw, ${this.imgCap}) * ${img.scale})`;
        imgEl.style.maxHeight = `${this._maxH * img.scale}px`;
        imgEl.src = img.path;
        // Handle load event — also check .complete for cached images
        imgEl.addEventListener('load', () => this.initSlideSize());
        slideDiv.appendChild(imgEl);
      } else {
        const videoEl = document.createElement('video');
        videoEl.autoplay = true;
        videoEl.loop = true;
        videoEl.muted = true;
        videoEl.playsInline = true;
        videoEl.dataset.scale = img.scale;
        videoEl.style.maxWidth = `calc(min(98vw, ${this.imgCap}) * ${img.scale})`;
        videoEl.style.maxHeight = `${this._maxH * img.scale}px`;
        const source = document.createElement('source');
        source.src = img.path;
        source.type = img.path.includes('.mov') ? 'video/quicktime' : 'video/mp4';
        videoEl.appendChild(source);
        videoEl.addEventListener('loadedmetadata', () => this.initSlideSize());
        slideDiv.appendChild(videoEl);
      }

      if (img.caption) {
        const cap = document.createElement('div');
        cap.className = 'slide-caption';
        cap.textContent = img.caption;
        slideDiv.appendChild(cap);
      }

      slideDiv.addEventListener('click', () => this.next());

      this.slideEls.push(slideDiv);
      slides.appendChild(slideDiv);
    });

    slider.appendChild(slides);

    // Dots
    const dotsContainer = document.createElement('div');
    dotsContainer.className = 'dots';
    this.dotEls = [];
    this.imgsWithTypes.forEach((_, i) => {
      const dot = document.createElement('div');
      dot.className = 'dot';
      dot.dataset.index = i;
      dot.addEventListener('click', () => this.goTo(i));
      this.dotEls.push(dot);
      dotsContainer.appendChild(dot);
    });

    slider.appendChild(dotsContainer);
    this.container.appendChild(slider);

    this.updateClasses();

    // Handle already-cached images that won't fire 'load'
    this.slideEls.forEach((slide) => {
      const img = slide.querySelector('img');
      if (img && img.complete && img.naturalHeight > 0) {
        this.initSlideSize();
      }
    });
  }

  // Touch swiping. The current slide follows the finger; releasing past a
  // threshold (or with a quick flick) changes slide. Swipes stop at the first
  // and last slide, while taps, arrows and dots work as usual.
  initSwipe() {
    const el = this.slidesEl;
    let start = null;
    let dx = 0;
    let horizontal = false;
    let swiped = false;

    const reset = () => {
      start = null;
      horizontal = false;
      el.classList.remove('dragging');
      el.style.removeProperty('--drag');
    };

    el.addEventListener('touchstart', (e) => {
      reset();
      swiped = false;
      dx = 0;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, time: e.timeStamp };
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
      if (!start) return;
      if (e.touches.length !== 1) return reset();
      const t = e.touches[0];
      dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!horizontal) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        // Vertical movement is a page scroll, so leave it alone
        if (Math.abs(dy) >= Math.abs(dx)) return reset();
        horizontal = true;
        swiped = true;
        el.classList.add('dragging');
      }
      // Resist when there is no slide in that direction
      const canMove = this.neighbor(dx < 0 ? 1 : -1) !== null;
      el.style.setProperty('--drag', (canMove ? dx : dx * 0.25) + 'px');
    }, { passive: true });

    el.addEventListener('touchend', (e) => {
      if (!start || !horizontal) return reset();
      const speed = Math.abs(dx) / Math.max(1, e.timeStamp - start.time);
      const far = Math.abs(dx) > 60 || (Math.abs(dx) > 20 && speed > 0.4);
      const target = this.neighbor(dx < 0 ? 1 : -1);
      reset();
      // Only the click fired by this same touch should be ignored
      setTimeout(() => { swiped = false; }, 50);
      if (far && target !== null) this.goTo(target);
    });

    el.addEventListener('touchcancel', reset);

    // A swipe should not also count as a tap
    el.addEventListener('click', (e) => {
      if (!swiped) return;
      swiped = false;
      e.stopPropagation();
      e.preventDefault();
    }, true);
  }

  // Index of the nearest visible slide in a direction, or null at the ends
  neighbor(dir) {
    for (let i = this.currSlide + dir; i >= 0 && i < this.imgsWithTypes.length; i += dir) {
      if (!this.isHidden(i)) return i;
    }
    return null;
  }

  isHidden(i) {
    return MOBILE_QUERY.matches && this.mobileHidden.includes(i);
  }

  // Apply captions, hidden slides and scales for the current viewport
  applyViewport() {
    const mobile = MOBILE_QUERY.matches;
    this.imgsWithTypes.forEach((img, i) => {
      const slide = this.slideEls[i];
      const display = this.isHidden(i) ? 'none' : '';
      slide.style.display = display;
      this.dotEls[i].style.display = display;

      const cap = slide.querySelector('.slide-caption');
      if (cap) {
        cap.textContent = (mobile && this.mobileCaptions[i]) || img.caption;
      }
      slide.querySelector('img, video').dataset.scale = mobile ? 1 : img.scale;
    });

    if (this.isHidden(this.currSlide)) this.next();
    this.updateCap(this.imgCap);
  }

  initSlideSize() {
    // Step 1: reset to viewport max (same as Svelte)
    const viewportMax = Math.max(0, window.innerHeight - 100);
    if (viewportMax > 80) {
      this.maxH = viewportMax;
    }

    // Step 2: force reflow, then measure and tighten synchronously.
    // In Svelte this happens reactively; here we force the browser to
    // lay out with the new maxH so we can measure the actual rendered size.
    const el = this.slidesEl.querySelector('img, video');
    if (el) {
      // Force layout so getBoundingClientRect reflects the new maxH constraint
      void el.offsetHeight;
      const rendered = el.getBoundingClientRect().height;
      if (rendered > 0 && rendered < this._maxH) {
        this.maxH = rendered;
      }
    }
  }

  updateClasses() {
    this.slideEls.forEach((el, i) => {
      el.classList.toggle('curr', i === this.currSlide);
      el.classList.toggle('before', i < this.currSlide);
      el.classList.toggle('after', i > this.currSlide);
    });
    this.dotEls.forEach((el, i) => {
      el.classList.toggle('active', i === this.currSlide);
    });
  }

  // Move by one slide, wrapping around and skipping hidden slides
  step(dir) {
    const n = this.imgsWithTypes.length;
    for (let i = 0; i < n; i++) {
      this.currSlide = (this.currSlide + dir + n) % n;
      if (!this.isHidden(this.currSlide)) break;
    }
    this.updateClasses();
  }

  next() {
    this.step(1);
  }

  prev() {
    this.step(-1);
  }

  goTo(index) {
    this.currSlide = index;
    this.updateClasses();
  }

  updateCap(newCap) {
    this.imgCap = newCap;
    const slider = this.container.querySelector('.slider');
    if (slider) {
      slider.style.maxWidth = `min(98vw, ${newCap})`;
    }
    this.slideEls.forEach((slide) => {
      const media = slide.querySelector('img, video');
      if (media) {
        media.style.maxWidth = `calc(min(98vw, ${newCap}) * ${media.dataset.scale || 1})`;
      }
    });
    // Re-measure height since width change affects rendered height
    this.initSlideSize();
  }
}

// Initialize all carousels and handle dynamic imgCap
document.addEventListener('DOMContentLoaded', () => {
  const carousels = [];
  document.querySelectorAll('[data-carousel]').forEach((el) => {
    carousels.push(new Carousel(el));
  });

  // Dynamic imgCap: match text-container content width
  const textContainer = document.querySelector('.text-container');
  function updateImgCap() {
    if (!textContainer) return;
    const style = window.getComputedStyle(textContainer);
    const paddingLeft = parseFloat(style.paddingLeft);
    const paddingRight = parseFloat(style.paddingRight);
    const contentWidth = textContainer.offsetWidth - paddingLeft - paddingRight;
    const cap = contentWidth + 'px';
    carousels.forEach((c) => {
      if (!c.container.dataset.fixedCap) {
        c.updateCap(cap);
      }
    });
  }

  updateImgCap();
  window.addEventListener('resize', updateImgCap);
});
