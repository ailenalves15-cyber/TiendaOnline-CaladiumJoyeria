
(() => {
  const gallery = document.getElementById("detailProductImage");
  if (!gallery) return;

  let lightbox = null;
  let zoomImage = null;
  let scale = 1;
  let translateX = 0;
  let translateY = 0;
  let pointers = new Map();
  let startDistance = 0;
  let startScale = 1;
  let startX = 0;
  let startY = 0;
  let startTranslateX = 0;
  let startTranslateY = 0;

  const MIN_SCALE = 1;
  const MAX_SCALE = 5;

  function createLightbox() {
    if (lightbox) return;

    lightbox = document.createElement("div");
    lightbox.className = "caladium-zoom";
    lightbox.innerHTML = `
      <button class="caladium-zoom-close" aria-label="Cerrar zoom">×</button>

      <div class="caladium-zoom-toolbar">
        <button type="button" data-zoom="out" aria-label="Alejar">−</button>
        <button type="button" data-zoom="reset">Restablecer</button>
        <button type="button" data-zoom="in" aria-label="Ampliar">+</button>
      </div>

      <div class="caladium-zoom-stage">
        <img class="caladium-zoom-image" alt="">
      </div>

      <p class="caladium-zoom-hint">
        Usá dos dedos para ampliar · Arrastrá para moverte
      </p>
    `;

    document.body.appendChild(lightbox);

    zoomImage = lightbox.querySelector(".caladium-zoom-image");

    lightbox.querySelector(".caladium-zoom-close")
      .addEventListener("click", closeZoom);

    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) closeZoom();
    });

    lightbox.querySelector('[data-zoom="in"]')
      .addEventListener("click", () => setScale(scale + 0.5));

    lightbox.querySelector('[data-zoom="out"]')
      .addEventListener("click", () => setScale(scale - 0.5));

    lightbox.querySelector('[data-zoom="reset"]')
      .addEventListener("click", resetZoom);

    const stage = lightbox.querySelector(".caladium-zoom-stage");

    stage.addEventListener("wheel", (event) => {
      event.preventDefault();
      setScale(scale + (event.deltaY < 0 ? 0.25 : -0.25));
    }, { passive: false });

    stage.addEventListener("pointerdown", pointerDown);
    stage.addEventListener("pointermove", pointerMove);
    stage.addEventListener("pointerup", pointerUp);
    stage.addEventListener("pointercancel", pointerUp);
  }

  function openZoom(src, alt) {
    createLightbox();

    zoomImage.src = src;
    zoomImage.alt = alt || "Detalle de la joya";

    resetZoom();

    lightbox.classList.add("is-open");
    lightbox.setAttribute("aria-hidden", "false");
    document.body.classList.add("caladium-zoom-open");
  }

  function closeZoom() {
    if (!lightbox) return;

    lightbox.classList.remove("is-open");
    lightbox.setAttribute("aria-hidden", "true");
    document.body.classList.remove("caladium-zoom-open");

    pointers.clear();
    resetZoom();
  }

  function updateImage() {
    if (!zoomImage) return;

    zoomImage.style.transform =
      `translate(${translateX}px, ${translateY}px) scale(${scale})`;

    zoomImage.style.cursor = scale > 1 ? "grab" : "zoom-in";
  }

  function setScale(value) {
    scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));

    if (scale === 1) {
      translateX = 0;
      translateY = 0;
    }

    updateImage();
  }

  function resetZoom() {
    scale = 1;
    translateX = 0;
    translateY = 0;
    updateImage();
  }

  function distanceBetween(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function midpoint(a, b) {
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2
    };
  }

  function pointerDown(event) {
    event.preventDefault();

    const stage = event.currentTarget;
    stage.setPointerCapture(event.pointerId);

    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (pointers.size === 1) {
      startX = event.clientX;
      startY = event.clientY;
      startTranslateX = translateX;
      startTranslateY = translateY;
    }

    if (pointers.size === 2) {
      const points = [...pointers.values()];
      startDistance = distanceBetween(points[0], points[1]);
      startScale = scale;

      const center = midpoint(points[0], points[1]);
      startX = center.x;
      startY = center.y;
      startTranslateX = translateX;
      startTranslateY = translateY;
    }
  }

  function pointerMove(event) {
    if (!pointers.has(event.pointerId)) return;

    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (pointers.size >= 2) {
      const points = [...pointers.values()];
      const distance = distanceBetween(points[0], points[1]);
      const center = midpoint(points[0], points[1]);

      if (startDistance > 0) {
        scale = Math.max(
          MIN_SCALE,
          Math.min(MAX_SCALE, startScale * (distance / startDistance))
        );
      }

      translateX = startTranslateX + (center.x - startX);
      translateY = startTranslateY + (center.y - startY);

      if (scale === 1) {
        translateX = 0;
        translateY = 0;
      }

      updateImage();
      return;
    }

    if (pointers.size === 1 && scale > 1) {
      translateX = startTranslateX + (event.clientX - startX);
      translateY = startTranslateY + (event.clientY - startY);
      updateImage();
    }
  }

  function pointerUp(event) {
    pointers.delete(event.pointerId);

    if (pointers.size === 1) {
      const remaining = [...pointers.values()][0];
      startX = remaining.x;
      startY = remaining.y;
      startTranslateX = translateX;
      startTranslateY = translateY;
    } else {
      startDistance = 0;
    }
  }

  // Se usa delegación porque la galería reemplaza la imagen
  // cada vez que se selecciona otra fotografía.
  gallery.addEventListener("click", (event) => {
    const img = event.target.closest("img");
    if (!img) return;

    openZoom(img.src, img.alt);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && lightbox?.classList.contains("is-open")) {
      closeZoom();
    }
  });
})();
