import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

/* CONFIGURACIÓN FIREBASE */

const firebaseConfig = {
  apiKey: "AIzaSyBhSKeja_c0F51t1u9YohHwsEnvZpyO7WE",
  authDomain: "caladium-joyeria.firebaseapp.com",
  projectId: "caladium-joyeria",
  storageBucket: "caladium-joyeria.firebasestorage.app",
  messagingSenderId: "248961385280",
  appId: "1:248961385280:web:1fbdc83c52f209fc6430a5"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const ADMIN_UID = "ULkrc4fyDSbATCPrOnfWW8kvM1n2";
const WHATSAPP_NUMBER = "5492284320153";
const CHECKOUT_WORKER_URL = "https://caladiu-pagos.ailenalves15.workers.dev";
const TRANSFER_ALIAS = "caladium.joyeria";

/* CONFIGURACIÓN CLOUDINARY */

const CLOUDINARY_CLOUD_NAME = "zcg0cygj";
const CLOUDINARY_UPLOAD_PRESET = "caladium_upload";

const CLOUDINARY_URL =
  `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;

/* DATOS INICIALES */

const images = {
  Collares: "assets/referencia.png",
  Aros: "assets/referencia.png",
  Pulseras: "assets/referencia.png",
  Anillos: "assets/referencia.png"
};

const defaultProducts = [
  {
    id: "1",
    name: "Collar Flor",
    category: "Collares",
    price: 18500,
    description: "Flor natural preservada en resina.",
    image: images.Collares,
    available: true
  },
  {
    id: "2",
    name: "Aros Botánicos",
    category: "Aros",
    price: 14500,
    description: "Pequeños detalles de naturaleza.",
    image: images.Aros,
    available: true
  },
  {
    id: "3",
    name: "Pulsera Silvestre",
    category: "Pulseras",
    price: 16900,
    description: "Flores naturales y detalles dorados.",
    image: images.Pulseras,
    available: true
  },
  {
    id: "4",
    name: "Anillo Botánico",
    category: "Anillos",
    price: 12500,
    description: "Una pequeña pieza de naturaleza.",
    image: images.Anillos,
    available: true
  }
];

/* VARIABLES */

function loadData(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

let products = [];
let flowers = [];
let catalogLoaded = false;
let cart = loadData("caladium_cart", []);
let pendingOrder = loadData("caladium_pending_order", null);

function savePendingOrder(order) {
  pendingOrder = order;
  if (order) {
    localStorage.setItem("caladium_pending_order", JSON.stringify(order));
  } else {
    localStorage.removeItem("caladium_pending_order");
  }
}

function clearPendingOrder() {
  savePendingOrder(null);
}

function fillCheckoutCustomer(customer = {}) {
  if (customer.name) $("buyerName").value = customer.name;
  if (customer.email) $("buyerEmail").value = customer.email;
  if (customer.phone) $("buyerPhone").value = customer.phone;
  if (customer.locality) $("buyerLocality").value = customer.locality;
  if (customer.province) $("buyerProvince").value = customer.province;
}

function pendingOrderCartItems(order) {
  return (order?.items || [])
    .filter(item => item?.id)
    .map(item => ({ id: String(item.id), quantity: 1 }));
}

let restoringPendingOrder = false;
async function restorePendingOrder() {
  if (!pendingOrder?.orderId || restoringPendingOrder || cancelingPendingOrder) return;

  restoringPendingOrder = true;
  const saved = pendingOrder;
  try {
    const response = await fetch(
      `${CHECKOUT_WORKER_URL}/order-status?orderId=${encodeURIComponent(saved.orderId)}`
    );
    const result = await response.json();
    if (cancelingPendingOrder || pendingOrder?.orderId !== saved.orderId) return;

    if (!response.ok) {
      if (response.status === 404 || response.status === 410) {
        clearPendingOrder();
        cart = [];
        saveCart();
        renderCart();
        showToast("La reserva anterior venció. Podés volver a elegir tu pieza.");
      }
      return;
    }

    if (["pending", "awaiting_transfer", "transfer_reported"].includes(result.status)) {
      pendingOrder = { ...saved, ...result };
      savePendingOrder(pendingOrder);
      cart = pendingOrderCartItems(pendingOrder);
      saveCart();
      fillCheckoutCustomer(result.customer || saved.customer || {});
      const savedMethod = document.querySelector(`input[name="checkoutPayment"][value="${result.paymentMethod}"]`);
      if (savedMethod) savedMethod.checked = true;
      if (typeof updateCheckoutPaymentUI === "function") updateCheckoutPaymentUI();
      renderCart();
      showToast("Tenés una compra pendiente. Podés continuar o cambiar el medio de pago.");
      return;
    }

    if (result.status === "processing_payment") {
      pendingOrder = { ...saved, status: "processing_payment" };
      savePendingOrder(pendingOrder);
      showToast("Mercado Pago está procesando tu pago. Estamos verificándolo.");
      return;
    }

    if (result.status === "paid") {
      clearPendingOrder();
      cart = [];
      saveCart();
      renderCart();
      showToast("¡Tu compra está confirmada! Gracias por elegir CALADIUM.");
      return;
    }

    if (["expired", "cancelled", "failed"].includes(result.status)) {
      clearPendingOrder();
      cart = [];
      saveCart();
      renderCart();
      showToast("La reserva anterior finalizó. Podés volver a elegir tu pieza.");
    }
  } catch (error) {
    console.warn("No se pudo consultar el pedido pendiente:", error);
    // Conservamos la reserva local; un fallo de conexión no debe borrar el carrito.
    if (!cancelingPendingOrder && pendingOrder?.orderId === saved.orderId) {
      cart = pendingOrderCartItems(saved);
      saveCart();
      fillCheckoutCustomer(saved.customer || {});
      renderCart();
    }
  } finally {
    restoringPendingOrder = false;
  }
}

cart = [
  ...new Map(
    (Array.isArray(cart) ? cart : []).map(item => [
      String(item.id),
      { id: String(item.id), quantity: 1 }
    ])
  ).values()
];

// Si la tienda se abrió desde Mercado Pago, recuperamos el producto del pedido
// pendiente incluso antes de que termine la consulta al servidor.
if (pendingOrder?.orderId && !cart.length) {
  cart = pendingOrderCartItems(pendingOrder);
}

let activeFilter = "Todos";
let currentUser = null;
let detailProductId = null;
let detailProductImages = [];
let detailProductImageIndex = 0;
let reservationRefreshTimer = null;
let cancelingPendingOrder = false;

const $ = id => document.getElementById(id);

function isProductTemporarilyReserved(product) {
  return Boolean(
    product?.reservedBy &&
    product?.reservedUntil &&
    Date.parse(product.reservedUntil) > Date.now()
  );
}

function productAvailabilityLabel(product) {
  if (!product?.available) return "No disponible";
  if (isProductTemporarilyReserved(product)) return "Temporalmente reservada";
  return "Disponible";
}

function money(value) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

// CALADIUM: 10% de descuento únicamente para pagos por transferencia.
function transferPrice(value) {
  return Math.round((Number(value) || 0) * 0.90);
}

function cartPublishedTotal() {
  return cart.reduce((sum, item) => {
    const product = products.find(p => p.id === item.id);
    return sum + (Number(product?.price) || 0);
  }, 0);
}

function cartTransferTotal() {
  return cart.reduce((sum, item) => {
    const product = products.find(p => p.id === item.id);
    return sum + transferPrice(product?.price || 0);
  }, 0);
}

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function notify(message) {
  const toast = $("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

// Alias de compatibilidad: el checkout y la administración usan estos nombres.
function showToast(message) { notify(message); }
function formatPrice(value) { return money(value); }
function escapeHTML(value) { return safe(value); }

function saveCart() {
  localStorage.setItem("caladium_cart", JSON.stringify(cart));
}

/* OBTENER TODAS LAS FOTOS DE UN PRODUCTO */

function isFallbackProductImage(url) {
  if (typeof url !== "string" || !url.trim()) return false;

  const normalized = url.trim().replace(/\\/g, "/").toLowerCase();

  return (
    normalized === "assets/referencia.png" ||
    normalized.endsWith("/assets/referencia.png") ||
    normalized === "./assets/referencia.png"
  );
}

function getProductImages(product) {
  if (!product) return [];

  const savedGallery = Array.isArray(product.images)
    ? product.images
    : [];

  // Primero mostramos las fotos propias (por ejemplo, las subidas a Cloudinary).
  const realImages = [
    ...savedGallery,
    product.image
  ].filter(url =>
    typeof url === "string" &&
    url.trim() &&
    !isFallbackProductImage(url)
  );

  const uniqueRealImages = [...new Set(realImages)];

  // La imagen local queda únicamente como respaldo si no hay fotos propias.
  if (uniqueRealImages.length) return uniqueRealImages;

  const fallback = [
    product.image,
    ...savedGallery
  ].find(url =>
    typeof url === "string" &&
    url.trim() &&
    isFallbackProductImage(url)
  );

  return fallback ? [fallback] : [];
}

/* FIRESTORE: CATÁLOGO COMPARTIDO */

function startCatalogListeners() {
  onSnapshot(collection(db, "products"), snapshot => {
    products = snapshot.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));
    catalogLoaded = true;

updateCollectionOptions();
renderProducts();
    renderCart();

    if (currentUser?.uid === ADMIN_UID) {
      renderAdminProducts();
    }

    // Actualizar la ficha si el producto cambia en Firestore.
    if (detailProductId) {
      const updatedProduct = products.find(
        product => product.id === detailProductId
      );

      if (updatedProduct) {
        updateProductDetail(updatedProduct);
      } else {
        closeProductDetail();
      }
    }

  }, error => {
    console.error("Error leyendo productos:", error);
    notify("No se pudieron cargar las joyas.");
  });

  onSnapshot(collection(db, "flowers"), snapshot => {
    flowers = snapshot.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    renderFlowers();

    if (currentUser?.uid === ADMIN_UID) {
      renderAdminFlowers();
    }

  }, error => {
    console.error("Error leyendo flores:", error);
    notify("No se pudieron cargar las flores.");
  });
}

/* MIGRAR DATOS ANTERIORES UNA SOLA VEZ SI FIRESTORE ESTÁ VACÍO */

async function migrateLocalCatalogIfNeeded() {
  try {
    const productSnapshot = await getDocs(collection(db, "products"));

    if (productSnapshot.empty) {
      const oldProducts = loadData("caladium_products", null);

      const productsToSave = oldProducts?.length
        ? oldProducts
        : defaultProducts;

      for (const product of productsToSave) {
        const { id, ...data } = product;

        await setDoc(
          doc(db, "products", String(id)),
          data
        );
      }
    }

    const flowerSnapshot = await getDocs(collection(db, "flowers"));

    if (flowerSnapshot.empty) {
      const oldFlowers = loadData("caladium_flowers", []);

      for (const flower of oldFlowers) {
        const { id, ...data } = flower;

        await setDoc(
          doc(db, "flowers", String(id)),
          data
        );
      }
    }

  } catch (error) {
    console.error("Error migrando catálogo:", error);
    notify("No se pudieron importar los datos anteriores.");
  }
}

/* SUBIR FOTOGRAFÍAS A CLOUDINARY */

async function uploadImage(file) {
  if (!file) return "";

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp"
  ];

  if (!allowedTypes.includes(file.type)) {
    throw new Error("Elegí una imagen JPG, PNG o WEBP.");
  }

  if (file.size > 8 * 1024 * 1024) {
    throw new Error("Cada imagen no puede superar los 8 MB.");
  }

  const formData = new FormData();

  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
  formData.append("folder", "caladium");

  const response = await fetch(CLOUDINARY_URL, {
    method: "POST",
    body: formData
  });

  const result = await response.json();

  if (!response.ok || !result.secure_url) {
    console.error("Error Cloudinary:", result);

    throw new Error(
      result.error?.message || "No se pudo subir la fotografía."
    );
  }

  return result.secure_url;
}

function selectedFile(inputId) {
  return $(inputId).files?.[0] || null;
}

/* FLORES DISPONIBLES */

function renderFlowers() {
  const grid = $("flowerGrid");

  if (!grid) return;

  const availableFlowers = flowers.filter(flower => flower.available);
  const unavailableFlowers = flowers.filter(flower => !flower.available);

  const orderedFlowers = [
    ...availableFlowers,
    ...unavailableFlowers
  ];

  grid.innerHTML = orderedFlowers.map(flower => `
    <article class="flower-card">

      <div class="flower-image">
        ${
          flower.image
            ? `<img src="${safe(flower.image)}" alt="${safe(flower.name)}" loading="lazy">`
            : `<div class="flower-image-placeholder">✿</div>`
        }
      </div>

      <div class="flower-info">

        <h3>${safe(flower.name)}</h3>

        <p class="flower-size">
          Tamaño aproximado: ${safe(flower.size)}
        </p>

        ${
          flower.description
            ? `<p class="flower-description">${safe(flower.description)}</p>`
            : ""
        }

        <span class="flower-status ${flower.available ? "available" : "unavailable"}">
          ${flower.available ? "Disponible" : "No disponible"}
        </span>

        ${
          flower.available
            ? `<button class="flower-choice-button" type="button"
                data-choose-flower="${safe(flower.id)}">
                Elegir para mi creación
              </button>`
            : ""
        }

      </div>
    </article>
  `).join("");
}

$("flowerGrid").addEventListener("click", event => {
  const button = event.target.closest("[data-choose-flower]");
  if (!button) return;

  const flower = flowers.find(
    item => item.id === button.dataset.chooseFlower
  );

  if (!flower || !flower.available) return;
    const message =
    `¡Hola, Caladium! 🌸 Me interesa utilizar la flor "${flower.name}"` +
    ` (tamaño aproximado: ${flower.size}) para una creación personalizada.` +
    ` ¿Podemos conversar sobre las opciones?`;

  sendWhatsApp(message);
});

/* PRODUCTOS Y FILTROS AVANZADOS */

function getProductCollection(product) {
  const description = String(product.description || "").trim();

  const match = description.match(
    /^(COLECCI[ÓO]N\s+[A-ZÁÉÍÓÚÜÑ]+(?:\s+[A-ZÁÉÍÓÚÜÑ]+)*)(?=\s+[A-ZÁÉÍÓÚÜÑ]*[a-záéíóúüñ])/
  );

  return match ? match[1].trim() : "";
}

let activeAvailability = "Todos";
let activeCollection = "Todas";
let activeSearch = "";
let activePriceSort = "default";

function updateCollectionOptions() {
  const select = $("collectionFilter");
  if (!select) return;

  const previousValue = select.value || activeCollection;

  const collections = [...new Set(
    products
      .map(product => getProductCollection(product))
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "es"));

  select.innerHTML = `
    <option value="Todas">Todas las colecciones</option>
    ${collections.map(collection => `
      <option value="${safe(collection)}">${safe(collection)}</option>
    `).join("")}
  `;

  if (collections.includes(previousValue)) {
    select.value = previousValue;
    activeCollection = previousValue;
  } else {
    select.value = "Todas";
    activeCollection = "Todas";
  }
}

function getFilteredProducts() {
  let result = [...products];

  // Filtro por categoría
  if (activeFilter !== "Todos") {
    result = result.filter(product =>
      product.category === activeFilter
    );
  }

  // Filtro por disponibilidad
  if (activeAvailability !== "Todos") {
    result = result.filter(product =>
      productAvailabilityLabel(product) === activeAvailability
    );
  }

  // Filtro por colección
  if (activeCollection !== "Todas") {
    result = result.filter(product =>
      getProductCollection(product) === activeCollection
    );
  }

  // Búsqueda por nombre, categoría, descripción o colección
  if (activeSearch) {
    const query = activeSearch.toLocaleLowerCase("es");

    result = result.filter(product => {
      const searchableText = [
        product.name,
        product.category,
        product.description,
        getProductCollection(product)
      ].join(" ").toLocaleLowerCase("es");

      return searchableText.includes(query);
    });
  }

  // Orden por precio
  if (activePriceSort === "asc") {
    result.sort((a, b) =>
      Number(a.price || 0) - Number(b.price || 0)
    );
  } else if (activePriceSort === "desc") {
    result.sort((a, b) =>
      Number(b.price || 0) - Number(a.price || 0)
    );
  }

  return result;
}

function renderProducts() {
  const grid = $("productGrid");
  if (!grid) return;

  const visible = getFilteredProducts();

  grid.innerHTML = visible.length
    ? visible.map(product => {
        const productImages = getProductImages(product);
        const firstImage = productImages[0];
        const collection = getProductCollection(product);

        const temporarilyReserved =
          isProductTemporarilyReserved(product);

        const availabilityClass = temporarilyReserved
          ? "reserved"
          : product.available
            ? "available"
            : "unavailable";

        const availabilityText =
          productAvailabilityLabel(product);

        return `
          <article class="product-card">

            <button class="product-image product-view-button"
              type="button"
              data-view-product="${safe(product.id)}"
              aria-label="Ver detalles de ${safe(product.name)}">

              ${
                firstImage
                  ? `<img src="${safe(firstImage)}" alt="${safe(product.name)}" loading="lazy">`
                  : `<span class="flower-image-placeholder">✿</span>`
              }

              <span class="product-view-label">Ver producto</span>

            </button>

            <div class="product-info">

              <h3>${safe(product.name)}</h3>

              ${
                collection
                  ? `<p class="product-collection">${safe(collection)}</p>`
                  : ""
              }

              <div class="product-bottom">

                <div class="product-price-status">
                  <div class="product-price-options">
                    <strong class="price-transfer">${money(transferPrice(product.price))}</strong>
                    <span class="price-original">Mercado Pago: ${money(product.price)}</span>
                    <small class="price-discount-note">10% OFF por transferencia</small>
                  </div>

                  <span class="product-availability ${availabilityClass}">
                    ${availabilityText}
                  </span>
                </div>

              </div>

            </div>
          </article>
        `;
      }).join("")
    : `<p class="empty-state">No encontramos piezas con esos filtros.</p>`;

  $("productsTitle").textContent =
    activeFilter === "Todos"
      ? "Piezas disponibles"
      : activeFilter;
}

/* FILTROS */

function filterProducts(category, scroll = true) {
  activeFilter = category;

  document.querySelectorAll("[data-filter]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.filter === category
    );
  });

  renderProducts();

  if (scroll) {
    $("productos").scrollIntoView({
      behavior: "smooth"
    });
  }
}

document.querySelectorAll("[data-filter]").forEach(button => {
  button.addEventListener("click", () => {
    filterProducts(button.dataset.filter);
  });
});

// Búsqueda
$("catalogSearch")?.addEventListener("input", event => {
  activeSearch = event.target.value.trim();
  renderProducts();
});

// Disponibilidad
$("availabilityFilter")?.addEventListener("change", event => {
  activeAvailability = event.target.value;
  renderProducts();
});

// Colección
$("collectionFilter")?.addEventListener("change", event => {
  activeCollection = event.target.value;
  renderProducts();
});

// Orden de precios
$("priceSort")?.addEventListener("change", event => {
  activePriceSort = event.target.value;
  renderProducts();
});

// Limpiar todos los filtros
$("clearFilters")?.addEventListener("click", () => {
  activeFilter = "Todos";
  activeAvailability = "Todos";
  activeCollection = "Todas";
  activeSearch = "";
  activePriceSort = "default";

  $("catalogSearch").value = "";
  $("availabilityFilter").value = "Todos";
  $("collectionFilter").value = "Todas";
  $("priceSort").value = "default";

  document.querySelectorAll("[data-filter]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.filter === "Todos"
    );
  });

  renderProducts();
});

/* VISTA DE DETALLE: GALERÍA DE FOTOGRAFÍAS */

function renderDetailGallery() {
  const mainImage = $("detailProductImage");
  const thumbnails = $("detailProductThumbnails");
  const previous = $("detailGalleryPrev");
  const next = $("detailGalleryNext");
  const counter = $("detailGalleryCounter");

  if (!mainImage || !thumbnails) return;

  const total = detailProductImages.length;
  if (total && detailProductImageIndex >= total) detailProductImageIndex = 0;
  const currentImage = detailProductImages[detailProductImageIndex];

  mainImage.innerHTML = currentImage
    ? `<img src="${safe(currentImage)}" alt="Fotografía ${detailProductImageIndex + 1} del producto" draggable="false">`
    : `<div class="product-detail-placeholder">✿</div>`;

  const hasMany = total > 1;
  if (previous) previous.hidden = !hasMany;
  if (next) next.hidden = !hasMany;
  if (counter) {
    counter.hidden = !hasMany;
    counter.textContent = hasMany ? `${detailProductImageIndex + 1} / ${total}` : "";
  }

  thumbnails.innerHTML = hasMany ? detailProductImages.map((image, index) => `
    <button
      type="button"
      class="detail-thumbnail ${index === detailProductImageIndex ? "active" : ""}"
      data-detail-image="${index}"
      aria-label="Ver fotografía ${index + 1}"
      aria-pressed="${index === detailProductImageIndex}"
    >
      <img src="${safe(image)}" alt="Miniatura ${index + 1}" loading="lazy">
    </button>
  `).join("") : "";
}

function changeDetailImage(direction) {
  const total = detailProductImages.length;
  if (total <= 1) return;
  detailProductImageIndex = (detailProductImageIndex + direction + total) % total;
  renderDetailGallery();
}

function updateProductDetail(product) {
  detailProductImages = getProductImages(product);

  if (detailProductImageIndex >= detailProductImages.length) {
    detailProductImageIndex = 0;
  }

  $("detailProductCategory").textContent =
    product.category || "CALADIUM";

  $("detailProductName").textContent =
    product.name || "Pieza botánica";

  $("detailProductPrice").innerHTML = `
    <span class="detail-transfer-price">${money(transferPrice(product.price))}</span>
    <span class="detail-price-note">10% OFF pagando por transferencia</span>
    <span class="detail-mercadopago-price">Mercado Pago: ${money(product.price)}</span>
  `;

  $("detailProductDescription").textContent =
    product.description || "Una pieza especial de CALADIUM.";

  const temporarilyReserved = isProductTemporarilyReserved(product);
  $("detailProductStatus").textContent = productAvailabilityLabel(product);
  $("detailProductStatus").classList.toggle(
    "unavailable",
    !product.available || temporarilyReserved
  );
  $("detailProductActions").hidden = !product.available || temporarilyReserved;
  const reservationMessage = $("detailReservationMessage");
  if (reservationMessage) {
    reservationMessage.hidden = !temporarilyReserved;
    reservationMessage.textContent = temporarilyReserved
      ? "Otra persona está realizando el proceso de compra de esta joya. La reserva dura 30 minutos; si no completa la compra, volverá a estar disponible. ¡Gracias por tu paciencia!"
      : "";
  }

  if (reservationRefreshTimer) clearTimeout(reservationRefreshTimer);
  if (temporarilyReserved) {
    const remaining = Math.max(0, Date.parse(product.reservedUntil) - Date.now()) + 150;
    reservationRefreshTimer = setTimeout(() => {
      const latestProduct = products.find(item => item.id === product.id);
      if (latestProduct && detailProductId === product.id) updateProductDetail(latestProduct);
    }, remaining);
  }

  if (temporarilyReserved) {
    $("detailProductStatus").title = "La reserva se libera automáticamente al cumplirse los 30 minutos.";
  } else {
    $("detailProductStatus").removeAttribute("title");
  }

  renderDetailGallery();
}

function openProductDetail(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;

  detailProductId = id;
  detailProductImageIndex = 0;

  updateProductDetail(product);

  const modal = $("productDetailModal");

  modal.classList.add("show");
  modal.setAttribute("aria-hidden", "false");

  document.body.classList.add("detail-modal-open");
}

function closeProductDetail() {
  const modal = $("productDetailModal");

  modal.classList.remove("show");
  modal.setAttribute("aria-hidden", "true");

  document.body.classList.remove("detail-modal-open");

  detailProductId = null;
  detailProductImages = [];
  detailProductImageIndex = 0;
  if (reservationRefreshTimer) clearTimeout(reservationRefreshTimer);
  reservationRefreshTimer = null;
}

$("productGrid").addEventListener("click", event => {
  const viewButton = event.target.closest("[data-view-product]");

  if (viewButton) {
    openProductDetail(viewButton.dataset.viewProduct);
  }
});

$("detailProductThumbnails").addEventListener("click", event => {
  const button = event.target.closest("[data-detail-image]");
  if (!button) return;

  const index = Number(button.dataset.detailImage);

  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= detailProductImages.length
  ) {
    return;
  }

  detailProductImageIndex = index;

  renderDetailGallery();
});

$("detailGalleryPrev").addEventListener("click", () => changeDetailImage(-1));
$("detailGalleryNext").addEventListener("click", () => changeDetailImage(1));

// Deslizamiento táctil para recorrer las fotos desde el celular.
const detailGalleryImage = $("detailProductImage");
let detailTouchStartX = 0;
let detailTouchStartY = 0;
detailGalleryImage.addEventListener("touchstart", event => {
  if (!event.touches || event.touches.length !== 1) return;
  detailTouchStartX = event.touches[0].clientX;
  detailTouchStartY = event.touches[0].clientY;
}, { passive: true });
detailGalleryImage.addEventListener("touchend", event => {
  if (!event.changedTouches || !event.changedTouches.length) return;
  const deltaX = event.changedTouches[0].clientX - detailTouchStartX;
  const deltaY = event.changedTouches[0].clientY - detailTouchStartY;
  if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
    changeDetailImage(deltaX < 0 ? 1 : -1);
  }
}, { passive: true });

$("closeProductDetail").addEventListener("click", closeProductDetail);

$("productDetailModal").addEventListener("click", event => {
  if (event.target === $("productDetailModal")) {
    closeProductDetail();
  }
});

document.addEventListener("keydown", event => {
  if (!$("productDetailModal").classList.contains("show")) return;
  if (event.key === "ArrowLeft") changeDetailImage(-1);
  if (event.key === "ArrowRight") changeDetailImage(1);
  if (event.key === "Escape") closeProductDetail();
});

$("detailAddToCart").addEventListener("click", () => {
  if (!detailProductId) return;

  addToCart(detailProductId);
  closeProductDetail();
});

document.addEventListener("keydown", event => {
  if (
    event.key === "Escape" &&
    $("productDetailModal").classList.contains("show")
  ) {
    closeProductDetail();
  }
});

/* CARRITO */

function addToCart(id) {
  if (pendingOrder?.orderId) {
    notify("Tenés una compra pendiente. Abrí el carrito para continuarla o cambiar el medio de pago.");
    return;
  }

  const product = products.find(item => item.id === id);

  if (!product || !product.available) {
    notify("Esta pieza ya no está disponible.");
    return;
  }

  if (isProductTemporarilyReserved(product)) {
    notify("Esta pieza está temporalmente reservada. Probá nuevamente en unos minutos.");
    return;
  }

  const existing = cart.find(item => item.id === id);

  if (existing) {
    notify("Esta pieza es única y ya está en tu carrito.");
    return;
  }

  cart.push({ id, quantity: 1 });

  renderCart();
  notify("Pieza agregada al carrito ♡");
}

function renderCart() {
  if (!catalogLoaded) {
    $("cartCount").textContent = cart.length;
    $("cartItems").innerHTML = cart.length
      ? '<p class="empty-state">Cargando tus piezas…</p>'
      : '<p class="empty-state">Tu carrito está vacío ♡</p>';
    $("cartTotal").textContent = money(0);
    if ($("cartMercadoPagoTotal")) $("cartMercadoPagoTotal").textContent = money(0);
    saveCart();
    return;
  }

  cart = cart
    .filter(item => products.some(product => product.id === item.id))
    .map(item => ({ id: item.id, quantity: 1 }));

  $("cartCount").textContent = cart.length;

  $("cartItems").innerHTML = cart.length
    ? cart.map(item => {
        const product = products.find(p => p.id === item.id);

        return `
          <div class="cart-row">

            ${
              getProductImages(product)[0]
                ? `<img src="${safe(getProductImages(product)[0])}" alt="${safe(product.name)}">`
                : ""
            }

            <div>
              <h4>${safe(product.name)}</h4>
              <small>1 pieza</small>
              <div class="cart-price-lines">
                <strong>${money(transferPrice(product.price))} <span>por transferencia</span></strong>
                <small>Mercado Pago: ${money(product.price)}</small>
              </div>
            </div>

            <div>
              <button class="remove-item"
                data-remove="${safe(product.id)}"
                type="button">
                Quitar
              </button>
            </div>

          </div>
        `;
            }).join("")
    : `<p class="empty-state">Tu carrito está vacío ♡</p>`;

  if (pendingOrder?.orderId) {
    $("cartItems").innerHTML += `
      <div class="pending-order-actions" style="margin-top:16px;padding-top:14px;border-top:1px solid #eaded4;">
        <p style="margin:0 0 10px;color:#76685f;font-size:12px;line-height:1.6;">
          Tenés una reserva activa. Para agregar o quitar piezas, primero cancelá esta reserva.
        </p>
        <button type="button" data-cancel-pending
          style="width:100%;padding:12px 14px;border:1px solid #c98f80;border-radius:8px;background:#fffaf7;color:#8f5f55;font:500 11px Montserrat,sans-serif;letter-spacing:.3px;cursor:pointer;">
          Cancelar reserva y modificar carrito
        </button>
      </div>
    `;
  }

  const publishedTotal = cartPublishedTotal();
  const discountedTotal = cartTransferTotal();

  $("cartTotal").textContent = money(discountedTotal);
  if ($("cartMercadoPagoTotal")) {
    $("cartMercadoPagoTotal").textContent = money(publishedTotal);
  }

  saveCart();
}

$("productGrid").addEventListener("click", event => {
  const button = event.target.closest("[data-add]");

  if (button) {
    addToCart(button.dataset.add);
  }
});

async function cancelPendingOrder() {
  if (!pendingOrder?.orderId || cancelingPendingOrder) return;
  const saved = pendingOrder;
  const confirmed = confirm("¿Querés cancelar esta reserva? La pieza se liberará y vas a poder agregar o quitar productos del carrito.");
  if (!confirmed) return;

  cancelingPendingOrder = true;
  const button = $("cartItems").querySelector("[data-cancel-pending]");
  if (button) {
    button.disabled = true;
    button.textContent = "Cancelando reserva…";
  }

  try {
    const response = await fetch(`${CHECKOUT_WORKER_URL}/cancel-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: saved.orderId })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      throw new Error(result.error || "No se pudo cancelar la reserva. No modificamos tu carrito.");
    }

    // La reserva ya fue cancelada y liberada en el servidor. Recuperamos sus
    // piezas como carrito editable y limpiamos el identificador pendiente.
    clearPendingOrder();
    cart = pendingOrderCartItems(saved);
    for (const item of cart) {
      const product = products.find(product => product.id === item.id);
      if (product) {
        product.reservedBy = "";
        product.reservedUntil = "";
      }
    }
    saveCart();
    renderCart();
    showToast("Reserva cancelada. Ya podés modificar tu carrito ♡");
  } catch (error) {
    console.error("Error cancelando reserva:", error);
    showToast(error.message || "No se pudo cancelar la reserva.");
    renderCart();
  } finally {
    cancelingPendingOrder = false;
  }
}

$("cartItems").addEventListener("click", event => {
  const cancelButton = event.target.closest("[data-cancel-pending]");
  if (cancelButton) {
    cancelPendingOrder();
    return;
  }

  const remove = event.target.closest("[data-remove]");

  if (!remove) return;
  if (pendingOrder?.orderId) {
    notify("Esta pieza forma parte de una reserva pendiente. Podés cambiar el medio de pago desde el checkout.");
    return;
  }

  cart = cart.filter(item => item.id !== remove.dataset.remove);

  renderCart();
});
// ==========================================
// CHECKOUT
// ==========================================

function openCheckout() {
  if (!cart.length) {
    showToast("Tu carrito está vacío.");
    return;
  }

  $("checkoutModal").classList.add("active");
  $("overlay").classList.add("active");
  renderCheckoutSummary();
}

function closeCheckout() {
  $("checkoutModal").classList.remove("active");
  $("overlay").classList.remove("active");
}

function renderCheckoutSummary() {
  const subtotal = cartPublishedTotal();
  const paymentMethod = document.querySelector(
    'input[name="checkoutPayment"]:checked'
  )?.value || "mercadopago";
  const isTransfer = paymentMethod === "transferencia";
  const transferTotal = cartTransferTotal();
  const discount = isTransfer ? subtotal - transferTotal : 0;
  const total = isTransfer ? transferTotal : subtotal;

  $("checkoutSubtotal").textContent = formatPrice(subtotal);
  $("checkoutDiscount").textContent = `−${formatPrice(discount)}`;
  $("checkoutDiscountRow").hidden = !isTransfer;
  $("checkoutGrandTotal").textContent = formatPrice(total);
}

function getCheckoutProducts() {
  return cart
    .map(item => products.find(product => product.id === item.id))
    .filter(Boolean);
}

function sendWhatsApp(message) {
  const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank");
}

$("checkout").addEventListener("click", openCheckout);
$("closeCheckout").addEventListener("click", closeCheckout);

function updateCheckoutPaymentUI() {
  const paymentMethod = document.querySelector(
    'input[name="checkoutPayment"]:checked'
  )?.value;
  const isTransfer = paymentMethod === "transferencia";

  $("transferInstructions").hidden = !isTransfer;
  $("confirmCheckout").textContent = isTransfer
    ? "Finalizar compra con 10% OFF"
    : "Continuar con Mercado Pago";
  renderCheckoutSummary();
}

document.querySelectorAll('input[name="checkoutPayment"]').forEach(input => {
  input.addEventListener("change", updateCheckoutPaymentUI);
});

updateCheckoutPaymentUI();

$("copyTransferAlias").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(TRANSFER_ALIAS);
    showToast("Alias copiado.");
  } catch {
    showToast("No se pudo copiar el alias.");
  }
});

$("checkoutForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!cart.length) {
    showToast("Tu carrito está vacío.");
    return;
  }

  const customer = {
    name: $("buyerName").value.trim(),
    email: $("buyerEmail").value.trim(),
    phone: $("buyerPhone").value.trim(),
    locality: $("buyerLocality").value.trim(),
    province: $("buyerProvince").value.trim()
  };

  const paymentMethod = document.querySelector(
    'input[name="checkoutPayment"]:checked'
  )?.value;

  const items = getCheckoutProducts();
  if (!items.length) {
    showToast("No se encontraron los productos del carrito.");
    return;
  }

  const subtotal = items.reduce(
    (sum, product) => sum + Number(product.price || 0),
    0
  );

  const button = $("confirmCheckout");
  button.disabled = true;
  const transferWindow = paymentMethod === "transferencia"
    ? window.open("about:blank", "_blank")
    : null;

  try {
    // Si ya existe una reserva activa, cambiamos el medio de pago de ESA MISMA
    // orden. No creamos una segunda reserva ni duplicamos el pedido.
    if (pendingOrder?.orderId) {
      const response = await fetch(`${CHECKOUT_WORKER_URL}/switch-payment-method`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: pendingOrder.orderId,
          paymentMethod
        })
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "No se pudo actualizar el medio de pago.");
      }

      pendingOrder = { ...pendingOrder, ...result };
      savePendingOrder(pendingOrder);
      fillCheckoutCustomer(result.customer || pendingOrder.customer || customer);

      if (paymentMethod === "mercadopago") {
        if (!result.checkoutUrl) throw new Error("No recibimos el enlace de Mercado Pago. Intentá nuevamente.");
        window.location.href = result.checkoutUrl;
        return;
      }

      const transferItems = result.items || pendingOrder.items || items.map(product => ({
        id: product.id,
        title: product.name,
        unit_price: String(product.price),
        quantity: 1
      }));
      const transferCustomer = result.customer || pendingOrder.customer || customer;
      const transferTotal = Number(result.total || pendingOrder.total || subtotal);
      const productLines = transferItems.map(item =>
        `• ${item.title || "Joya CALADIUM"} - ${formatPrice(item.unit_price)}`
      ).join("\n");
      const message = [
        "¡Hola! Quiero continuar mi compra en CALADIUM y elegí transferencia.",
        "",
        `Número de reserva: ${result.orderId || pendingOrder.orderId}`,
        `Nombre: ${transferCustomer.name || ""}`,
        `Email: ${transferCustomer.email || ""}`,
        `Teléfono: ${transferCustomer.phone || ""}`,
        `Localidad: ${transferCustomer.locality || ""}`,
        `Provincia: ${transferCustomer.province || ""}`,
        "",
        "Productos:",
        productLines,
        "",
        `Total de las joyas: ${formatPrice(transferTotal)}`,
        `Alias: ${TRANSFER_ALIAS}`,
        "Titular: Ailen Florencia Alves",
        "",
        "Voy a enviarte el comprobante por este medio. Entiendo que la compra queda confirmada cuando CALADIUM verifique la transferencia."
      ].join("\n");
      const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

      try {
        await fetch(`${CHECKOUT_WORKER_URL}/notify-transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: result.orderId || pendingOrder.orderId })
        });
      } catch (notifyError) {
        console.warn("No se pudo registrar el aviso de WhatsApp:", notifyError);
      }

      cart = [];
      renderCart();
      closeCheckout();
      showToast("Tu misma reserva quedó configurada para transferencia ♡");
      if (transferWindow && !transferWindow.closed) {
        transferWindow.location.href = whatsappUrl;
      } else {
        window.location.href = whatsappUrl;
      }
      return;
    }

    if (paymentMethod === "transferencia") {
      const response = await fetch(`${CHECKOUT_WORKER_URL}/create-transfer-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer,
          items: items.map(product => ({ id: product.id, quantity: 1 }))
        })
      });
      const result = await response.json();
      if (!response.ok || !result.orderId) {
        throw new Error(result.error || "No se pudo reservar tu pieza. Intentá nuevamente.");
      }

      pendingOrder = {
        orderId: result.orderId,
        paymentMethod: "transferencia",
        status: "awaiting_transfer",
        expiresAt: result.expiresAt,
        total: result.total,
        customer,
        items: result.items || items.map(product => ({
          id: product.id,
          title: product.name,
          unit_price: String(transferPrice(product.price)),
          regular_unit_price: String(product.price),
          quantity: 1
        }))
      };
      savePendingOrder(pendingOrder);

      const transferOrderItems = result.items || items.map(product => ({
        id: product.id,
        title: product.name,
        unit_price: String(transferPrice(product.price)),
        quantity: 1
      }));
      const productLines = transferOrderItems.map(item =>
        `• ${item.title || "Joya CALADIUM"} - ${formatPrice(item.unit_price)}`
      ).join("\n");
      const message = [
        "¡Hola! Ya inicié mi compra en CALADIUM y elegí transferencia.",
        "",
        `Número de reserva: ${result.orderId}`,
        `Nombre: ${customer.name}`,
        `Email: ${customer.email}`,
        `Teléfono: ${customer.phone}`,
        `Localidad: ${customer.locality}`,
        `Provincia: ${customer.province}`,
        "",
        "Productos:",
        productLines,
        "",
        `Subtotal a precio publicado: ${formatPrice(subtotal)}`,
        `Descuento por transferencia (10%): −${formatPrice(subtotal - Number(result.total || transferPrice(subtotal)))}`,
        `Total de las joyas: ${formatPrice(result.total || transferPrice(subtotal))}`,
        `Alias: ${TRANSFER_ALIAS}`,
        "Titular: Ailen Florencia Alves",
        "",
        "Voy a enviarte el comprobante por este medio. Entiendo que la compra queda confirmada cuando CALADIUM verifique la transferencia."
      ].join("\n");
      const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

      cart = [];
      renderCart();
      closeCheckout();
      showToast("Tu pieza quedó reservada durante 30 minutos ♡");

      try {
        await fetch(`${CHECKOUT_WORKER_URL}/notify-transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: result.orderId })
        });
      } catch (notifyError) {
        console.warn("No se pudo registrar el aviso de WhatsApp:", notifyError);
      }

      if (transferWindow && !transferWindow.closed) {
        transferWindow.location.href = whatsappUrl;
      } else {
        window.location.href = whatsappUrl;
      }
      return;
    }

    if (paymentMethod === "mercadopago") {
      const response = await fetch(`${CHECKOUT_WORKER_URL}/create-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer,
          items: items.map(product => ({ id: product.id, quantity: 1 }))
        })
      });
      const result = await response.json();
      if (!response.ok || !result.checkoutUrl) {
        throw new Error(result.error || "No se pudo iniciar el pago con Mercado Pago.");
      }

      pendingOrder = {
        orderId: result.orderId,
        paymentMethod: "mercadopago",
        status: "pending",
        checkoutUrl: result.checkoutUrl,
        expiresAt: result.expiresAt,
        total: result.total,
        customer,
        items: result.items || items.map(product => ({
          id: product.id,
          title: product.name,
          unit_price: String(product.price),
          quantity: 1
        }))
      };
      savePendingOrder(pendingOrder);
      // Guardamos la orden antes de salir a Mercado Pago y dejamos que la tienda
      // la recupere al volver, incluso si Firestore tarda en cargar.
      cart = [];
      renderCart();
      window.location.href = result.checkoutUrl;
      return;
    }

    showToast("Seleccioná un medio de pago.");
  } catch (error) {
    if (transferWindow && !transferWindow.closed) transferWindow.close();
    console.error("Error en checkout:", error);
    showToast(error.message || "Ocurrió un error al procesar el pedido.");
  } finally {
    button.disabled = false;
  }
});

// ==========================================
// ADMINISTRACIÓN
// ==========================================

function showAdminLogin() {
  $("adminLogin").hidden = false;
  $("adminPanel").hidden = true;
  $("adminLogin").classList.remove("hidden");
  $("adminPanel").classList.add("hidden");
  $("adminModal").classList.add("active", "show");
}

function showAdminPanel() {
  $("adminLogin").hidden = true;
  $("adminPanel").hidden = false;
  $("adminLogin").classList.add("hidden");
  $("adminPanel").classList.remove("hidden");
  $("adminModal").classList.add("active", "show");
  renderAdminProducts();
  renderAdminFlowers();
  loadPendingPayments();
}

function closeAdmin() {
  $("adminModal").classList.remove("active", "show");
}

$("adminOpen").addEventListener("click", () => {
  if (auth.currentUser?.uid === ADMIN_UID) {
    showAdminPanel();
  } else {
    showAdminLogin();
  }
});

$("closeAdmin").addEventListener("click", closeAdmin);

$("loginButton").addEventListener("click", async () => {
  const email = $("adminEmail").value.trim();
  const password = $("adminPassword").value;

  $("loginMessage").textContent = "";

  try {
    const credential = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    if (credential.user.uid !== ADMIN_UID) {
      await signOut(auth);
      throw new Error("No tenés permisos para ingresar.");
    }

    showAdminPanel();
  } catch (error) {
    $("loginMessage").textContent =
      error.message || "No se pudo iniciar sesión.";
  }
});

$("logout").addEventListener("click", async () => {
  await signOut(auth);
  closeAdmin();
});

// Botón para cerrar el panel sin cerrar la sesión.
const adminFooterActions = document.createElement("div");
adminFooterActions.className = "admin-footer-actions";

const closeAdminPanelButton = document.createElement("button");
closeAdminPanelButton.type = "button";
closeAdminPanelButton.id = "closeAdminPanel";
closeAdminPanelButton.textContent = "Cerrar";
closeAdminPanelButton.addEventListener("click", closeAdmin);

const logoutButton = $("logout");
logoutButton.parentNode.insertBefore(adminFooterActions, logoutButton);
adminFooterActions.append(logoutButton, closeAdminPanelButton);

const adminEnhancementStyles = document.createElement("style");
adminEnhancementStyles.textContent = `
  .admin-footer-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: flex-end;
    align-items: center;
    margin-top: 22px;
  }

  .admin-footer-actions button {
    min-height: 42px;
    padding: 10px 18px;
    border: 1px solid #d8c7b9;
    border-radius: 6px;
    background: #fbf3eb;
    color: #59483e;
    font: inherit;
    cursor: pointer;
  }

  .admin-footer-actions #closeAdminPanel {
    background: #6f806b;
    border-color: #6f806b;
    color: #fff;
  }
`;

document.head.appendChild(adminEnhancementStyles);

onAuthStateChanged(auth, user => {
  if (user?.uid === ADMIN_UID && $("adminModal").classList.contains("active")) {
    showAdminPanel();
  }
});


// ==========================================
// PAGOS PENDIENTES - TRANSFERENCIAS
// ==========================================

async function adminRequest(path, options = {}) {
  const user = auth.currentUser;
  if (!user || user.uid !== ADMIN_UID) throw new Error("Iniciá sesión como administradora.");
  const token = await user.getIdToken();
  const response = await fetch(`${CHECKOUT_WORKER_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "No se pudo completar la operación.");
  return result;
}

function renderPendingPayments(orders) {
  const container = $("pendingPayments");
  if (!container) return;
  if (!orders.length) {
    container.innerHTML = '<p class="admin-empty">No hay transferencias pendientes de revisión ♡</p>';
    return;
  }
  container.innerHTML = orders.map(order => {
    const customer = order.customer || {};
    const productsText = (order.items || []).map(item =>
      `<li>${escapeHTML(item.title || "Joya CALADIUM")} · ${formatPrice(item.unit_price)}</li>`
    ).join("");
    const reported = order.status === "transfer_reported";
    return `
      <article class="pending-payment-card">
        <div class="pending-payment-top">
          <strong>${escapeHTML(customer.name || "Cliente")}</strong>
          <span class="pending-payment-state ${reported ? "reported" : "waiting"}">${reported ? "Se abrió WhatsApp" : "Esperando aviso"}</span>
        </div>
        <p>${escapeHTML(customer.email || "")} · ${escapeHTML(customer.phone || "")}</p>
        <p>${escapeHTML(customer.locality || "")}${customer.province ? `, ${escapeHTML(customer.province)}` : ""}</p>
        <ul>${productsText}</ul>
        <div class="pending-payment-total">Total: <strong>${formatPrice(order.total)}</strong></div>
        <small>Reserva hasta: ${new Date(order.expiresAt).toLocaleString("es-AR")}</small>
        <button type="button" data-confirm-transfer="${escapeHTML(order.orderId)}">Confirmar transferencia recibida</button>
      </article>`;
  }).join("");
}

$("refreshPendingPayments")?.addEventListener("click", loadPendingPayments);

async function loadPendingPayments() {
  const container = $("pendingPayments");
  if (!container || auth.currentUser?.uid !== ADMIN_UID) return;
  container.innerHTML = '<p class="admin-empty">Cargando transferencias...</p>';
  try {
    const result = await adminRequest("/admin/pending-transfers");
    renderPendingPayments(result.orders || []);
  } catch (error) {
    console.error("Error cargando pagos pendientes:", error);
        container.innerHTML = `<p class="admin-empty">${escapeHTML(error.message)}</p>`;
  }
}

$("pendingPayments")?.addEventListener("click", async event => {
  const button = event.target.closest("[data-confirm-transfer]");
  if (!button) return;
  const orderId = button.dataset.confirmTransfer;
  if (!confirm("Confirmá solamente si verificaste que el dinero ingresó a tu cuenta. ¿La transferencia fue recibida?")) return;
  button.disabled = true;
  try {
    await adminRequest("/admin/confirm-transfer", {
      method: "POST",
      body: JSON.stringify({ orderId })
    });
    showToast("Transferencia confirmada. La pieza quedó vendida.");
    await loadPendingPayments();
  } catch (error) {
    showToast(error.message || "No se pudo confirmar la transferencia.");
    button.disabled = false;
  }
});

// ==========================================
// FORMULARIO DE PRODUCTOS
// ==========================================

let selectedProductFiles = [];
let removedExistingProductImages = [];
const productFilePreviewUrls = new WeakMap();

const productImagePreview = document.createElement("div");
productImagePreview.id = "productImagePreview";
productImagePreview.className = "product-image-preview";
$("productImageName").insertAdjacentElement("afterend", productImagePreview);

// Estilos de la galería de fotografías.
const productPreviewStyles = document.createElement("style");

productPreviewStyles.textContent = `
  .product-image-preview {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(105px, 1fr));
    gap: 12px;
    margin: 14px 0 20px;
  }

  .product-preview-item {
    position: relative;
    aspect-ratio: 1 / 1;
    border-radius: 9px;
    overflow: hidden;
    background: #f4eee8;
    border: 1px solid #e8ddd3;
  }

  .product-preview-item img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .product-preview-item button {
    position: absolute;
    top: 5px;
    right: 5px;
    width: 27px;
    height: 27px;
    border: none;
    border-radius: 50%;
    background: rgba(70, 50, 43, .85);
    color: white;
    font-size: 19px;
    line-height: 1;
    cursor: pointer;
  }

  .product-preview-item small {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    padding: 5px;
    background: rgba(0, 0, 0, .55);
    color: white;
    font-size: 10px;
    text-align: center;
  }
`;

document.head.appendChild(productPreviewStyles);

function getCurrentProductImages() {
  const existing = products.find(
    product => product.id === $("productId").value
  );

  return getProductImages(existing).filter(
    url => !removedExistingProductImages.includes(url)
  );
}

function updateProductImageMessage() {
  const existingCount = getCurrentProductImages().length;
  const newCount = selectedProductFiles.length;

  if (newCount && existingCount) {
    $("productImageName").textContent =
      `${newCount} foto(s) nueva(s) seleccionada(s). ${existingCount} foto(s) actual(es).`;
  } else if (newCount) {
    $("productImageName").textContent =
      `${newCount} foto(s) nueva(s) seleccionada(s).`;
  } else if (existingCount) {
    $("productImageName").textContent =
      `${existingCount} fotografía(s) del producto.`;
  } else {
    $("productImageName").textContent =
      "Podés agregar fotografías de a una o varias veces.";
  }

  renderProductImagePreview();
}

function renderProductImagePreview() {
  const existingImages = getCurrentProductImages();

  const savedHTML = existingImages.map((url, index) => `
    <div class="product-preview-item">
      <img src="${escapeHTML(url)}" alt="Fotografía actual ${index + 1}">
      <button type="button"
        data-remove-existing-image="${index}"
        aria-label="Quitar fotografía">×</button>
      <small>Foto actual</small>
    </div>
  `).join("");

  const newHTML = selectedProductFiles.map((file, index) => {
    let previewUrl = productFilePreviewUrls.get(file);

    if (!previewUrl) {
      previewUrl = URL.createObjectURL(file);
      productFilePreviewUrls.set(file, previewUrl);
    }

    return `
      <div class="product-preview-item">
        <img src="${previewUrl}" alt="${escapeHTML(file.name)}">
        <button type="button"
          data-remove-new-image="${index}"
          aria-label="Quitar fotografía">×</button>
        <small>Foto nueva</small>
      </div>
    `;
  }).join("");

  productImagePreview.innerHTML = savedHTML + newHTML;
}

// Quitar fotografías actuales o nuevas.
productImagePreview.addEventListener("click", event => {
  const removeExisting = event.target.closest("[data-remove-existing-image]");
  const removeNew = event.target.closest("[data-remove-new-image]");

  if (removeExisting) {
    const index = Number(removeExisting.dataset.removeExistingImage);
    const images = getCurrentProductImages();
    const url = images[index];

    if (url) {
      removedExistingProductImages.push(url);
      updateProductImageMessage();
    }

    return;
  }

  if (removeNew) {
    const index = Number(removeNew.dataset.removeNewImage);
    const file = selectedProductFiles[index];

    if (file) {
      const previewUrl = productFilePreviewUrls.get(file);

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }

      selectedProductFiles.splice(index, 1);
      updateProductImageMessage();
    }
  }
});

function clearProductForm() {
  $("productForm").reset();
  $("productId").value = "";

  selectedProductFiles.forEach(file => {
    const previewUrl = productFilePreviewUrls.get(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  });

  selectedProductFiles = [];
  removedExistingProductImages = [];
  $("productImages").value = "";

  updateProductImageMessage();
}

$("clearForm").addEventListener("click", clearProductForm);

// Acumular fotografías nuevas aunque se abra el selector varias veces.
$("productImages").addEventListener("change", event => {
  const newFiles = [...event.target.files];

  for (const file of newFiles) {
    const alreadyAdded = selectedProductFiles.some(existing =>
      existing.name === file.name &&
      existing.size === file.size &&
      existing.lastModified === file.lastModified
    );

    if (!alreadyAdded) {
      selectedProductFiles.push(file);
    }
  }

  event.target.value = "";
  updateProductImageMessage();
});

$("productForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (auth.currentUser?.uid !== ADMIN_UID) {
    showToast("No tenés permisos para realizar esta acción.");
    return;
  }

  const button = $("productForm").querySelector('[type="submit"]');
  button.disabled = true;

  try {
    const id = $("productId").value || String(Date.now());
    const existing = products.find(product => product.id === id);

    // Conservar solamente las fotografías actuales que no fueron quitadas.
    const existingImages = getCurrentProductImages();

    // Subir las fotografías nuevas.
    const uploadedImages = await Promise.all(
      selectedProductFiles.map(file => uploadImage(file))
    );

    const allImages = [
      ...new Set([...existingImages, ...uploadedImages])
    ];

    const category = $("productCategory").value;

    const productData = {
      name: $("productName").value.trim(),
      category,
      price: Number($("productPrice").value),
      description: $("productDescription").value.trim(),
      available: $("productAvailable").checked,
      image: allImages[0] || images[category] || "",
      images: allImages
    };

    await setDoc(
      doc(db, "products", id),
      productData,
      { merge: true }
    );

    showToast("Producto guardado correctamente.");
    clearProductForm();

  } catch (error) {
    console.error("Error guardando producto:", error);
    showToast(error.message || "No se pudo guardar el producto.");

  } finally {
    button.disabled = false;
  }
});

function renderAdminProducts() {
  $("adminProducts").innerHTML = products.map(product => `
    <div class="admin-item">
      <div>
        <strong>${escapeHTML(product.name)}</strong>
        <small>${formatPrice(product.price)}</small>
      </div>

      <div class="admin-item-actions">
        <button type="button" data-edit-product="${escapeHTML(product.id)}">
          Editar
        </button>

        <button type="button" data-delete-product="${escapeHTML(product.id)}">
          Eliminar
        </button>
      </div>
    </div>
  `).join("");
}

$("adminProducts").addEventListener("click", async event => {
  const editButton = event.target.closest("[data-edit-product]");
  const deleteButton = event.target.closest("[data-delete-product]");

  if (editButton) {
    const product = products.find(
      item => item.id === editButton.dataset.editProduct
    );

    if (!product) return;

    // Reiniciar selecciones anteriores.
    selectedProductFiles.forEach(file => {
      const previewUrl = productFilePreviewUrls.get(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    });

    selectedProductFiles = [];
    removedExistingProductImages = [];

    $("productId").value = product.id;
    $("productName").value = product.name || "";
    $("productCategory").value = product.category || "";
    $("productPrice").value = product.price || "";
    $("productDescription").value = product.description || "";
    $("productAvailable").checked = product.available !== false;
    $("productImages").value = "";

    updateProductImageMessage();

    $("productForm").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

    return;
  }

  if (deleteButton) {
    if (auth.currentUser?.uid !== ADMIN_UID) return;

    const id = deleteButton.dataset.deleteProduct;

    if (!confirm("¿Querés eliminar este producto?")) return;

    try {
      await deleteDoc(doc(db, "products", id));
      showToast("Producto eliminado.");
    } catch (error) {
      console.error(error);
      showToast("No se pudo eliminar el producto.");
    }
  }
});

// ==========================================
// FORMULARIO DE FLORES
// ==========================================

function clearFlowerForm() {
  $("flowerForm").reset();
  $("flowerId").value = "";
  $("flowerImageName").textContent = "Seleccionar fotografía";
}

$("clearFlowerForm").addEventListener("click", clearFlowerForm);

$("flowerImage").addEventListener("change", event => {
  const file = event.target.files[0];

  $("flowerImageName").textContent = file
    ? file.name
    : "Seleccionar fotografía";
});

$("flowerForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (auth.currentUser?.uid !== ADMIN_UID) {
    showToast("No tenés permisos para realizar esta acción.");
    return;
  }

  const button = $("flowerForm").querySelector('[type="submit"]');
  button.disabled = true;

  try {
    const id = $("flowerId").value || String(Date.now());
    const existing = flowers.find(flower => flower.id === id);

    let image = existing?.image || "";

    const file = $("flowerImage").files[0];

    if (file) {
      image = await uploadImage(file);
    }

    const flowerData = {
      name: $("flowerName").value.trim(),
      size: $("flowerSize").value.trim(),
      description: $("flowerDescription").value.trim(),
      available: $("flowerAvailable").checked,
      image
    };

    await setDoc(
      doc(db, "flowers", id),
      flowerData,
      { merge: true }
    );

    showToast("Flor guardada correctamente.");
    clearFlowerForm();
  } catch (error) {
    console.error("Error guardando flor:", error);
    showToast("No se pudo guardar la flor.");
  } finally {
    button.disabled = false;
  }
});

function renderAdminFlowers() {
  $("adminFlowers").innerHTML = flowers.map(flower => `
    <div class="admin-item">
      <div>
        <strong>${escapeHTML(flower.name)}</strong>
        <small>${escapeHTML(flower.size || "")}</small>
      </div>
      <div class="admin-item-actions">
        <button type="button" data-edit-flower="${escapeHTML(flower.id)}">
          Editar
        </button>
        <button type="button" data-delete-flower="${escapeHTML(flower.id)}">
          Eliminar
        </button>
      </div>
    </div>
  `).join("");
}

$("adminFlowers").addEventListener("click", async event => {
  const editButton = event.target.closest("[data-edit-flower]");
  const deleteButton = event.target.closest("[data-delete-flower]");

  if (editButton) {
    const flower = flowers.find(
      item => item.id === editButton.dataset.editFlower
    );

    if (!flower) return;

    $("flowerId").value = flower.id;
    $("flowerName").value = flower.name || "";
    $("flowerSize").value = flower.size || "";
    $("flowerDescription").value = flower.description || "";
    $("flowerAvailable").checked = flower.available !== false;
    $("flowerImage").value = "";

    $("flowerImageName").textContent =
      flower.image
        ? "La fotografía actual se conserva si no seleccionás otra."
        : "Seleccionar fotografía";

    $("flowerForm").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

    return;
  }

  if (deleteButton) {
    if (auth.currentUser?.uid !== ADMIN_UID) return;

    const id = deleteButton.dataset.deleteFlower;

    if (!confirm("¿Querés eliminar esta flor?")) return;

    try {
      await deleteDoc(doc(db, "flowers", id));
      showToast("Flor eliminada.");
    } catch (error) {
      console.error(error);
      showToast("No se pudo eliminar la flor.");
    }
  }
});


// ==========================================
// MENÚ, BÚSQUEDA Y CONTACTO
// Las clases coinciden con los selectores del CSS responsive.

$("menuToggle").addEventListener("click", () => {
  const navigation = $("navigation");
  const isOpen = navigation.classList.toggle("open");
  $("menuToggle").setAttribute("aria-expanded", String(isOpen));
  $("menuToggle").setAttribute("aria-label", isOpen ? "Cerrar menú" : "Abrir menú");
});

document.querySelectorAll("#navigation > a").forEach(link => {
  link.addEventListener("click", () => {
    $("navigation").classList.remove("open");
    $("menuToggle").setAttribute("aria-expanded", "false");
    $("menuToggle").setAttribute("aria-label", "Abrir menú");
  });
});

$("searchButton").addEventListener("click", () => {
  const term = prompt("¿Qué joya o flor estás buscando?");
  if (term === null || !term.trim()) return;

  const query = term.trim().toLocaleLowerCase("es");

  const product = products.find(item =>
    `${item.name || ""} ${item.category || ""} ${item.description || ""}`
      .toLocaleLowerCase("es")
      .includes(query)
  );

  if (product) {
    filterProducts(product.category || "Todos");
    openProductDetail(product.id);
    return;
  }

  const flower = flowers.find(item =>
    `${item.name || ""} ${item.description || ""}`
      .toLocaleLowerCase("es")
      .includes(query)
  );

  if (flower) {
    $("flores").scrollIntoView({ behavior: "smooth" });
    return;
  }

  notify("No encontramos coincidencias. Probá con otro nombre.");
});

function closeContactDropdown() {
  $("navContact").classList.remove("open");
  $("contactDropdown").hidden = true;
  $("contactToggle").setAttribute("aria-expanded", "false");
}

$("contactToggle").addEventListener("click", () => {
  const dropdown = $("contactDropdown");
  const willOpen = dropdown.hidden;
  dropdown.hidden = !willOpen;
  $("navContact").classList.toggle("open", willOpen);
  $("contactToggle").setAttribute("aria-expanded", String(willOpen));
});

document.addEventListener("click", event => {
  if (!$("navContact").contains(event.target)) closeContactDropdown();
});

document.querySelectorAll(".contact-dropdown-link").forEach(link => {
  link.addEventListener("click", () => {
    closeContactDropdown();
    $("navigation").classList.remove("open");
    $("menuToggle").setAttribute("aria-expanded", "false");
  });
});

function openCart() {
  $("cartDrawer").classList.add("active", "open");
  $("overlay").classList.add("active", "show");
}

function closeCart() {
  $("cartDrawer").classList.remove("active", "open");
  $("overlay").classList.remove("active", "show");
}

$("closeCart").addEventListener("click", closeCart);
$("openCart").addEventListener("click", openCart);

$("overlay").addEventListener("click", () => {
  closeCart();
  $("checkoutModal").classList.remove("active", "show");
  closeAdmin();
});

$("year").textContent = new Date().getFullYear();


// ==========================================
// INICIALIZACIÓN
// ==========================================

renderProducts();
renderFlowers();
renderCart();

// Actualiza las etiquetas de reserva aunque la página permanezca abierta.
setInterval(() => {
  renderProducts();
  if (pendingOrder?.status === "processing_payment") restorePendingOrder();
  if (detailProductId) {
    const currentProduct = products.find(item => item.id === detailProductId);
    if (currentProduct) updateProductDetail(currentProduct);
  }
}, 15000);

// Importa el catálogo local anterior si Firestore todavía está vacío y luego
// mantiene productos y flores sincronizados en tiempo real.
migrateLocalCatalogIfNeeded().finally(() => {
  startCatalogListeners();
  restorePendingOrder();
});

// Volver desde Mercado Pago o WhatsApp puede restaurar la página desde memoria
// (bfcache), sin recargarla. Recuperamos entonces el mismo pedido pendiente.
window.addEventListener("pageshow", () => restorePendingOrder());
window.addEventListener("focus", () => restorePendingOrder());

if (window.location.search.includes("pago=success")) {
  showToast("Estamos verificando tu pago. Te confirmaremos cuando se acredite.");
}
