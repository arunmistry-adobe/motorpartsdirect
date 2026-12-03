/* eslint-disable */
var CustomImportScript = (() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // tools/importer/import-home.js
  var import_home_exports = {};
  __export(import_home_exports, {
    default: () => import_home_default
  });

  // tools/importer/parsers/widget-vehicle-search.js
  function parse(element, { document }) {
    const headingEl = element.querySelector(".panel-heading .panel-title, h2.panel-title, h2, h3");
    const heading = (headingEl ? headingEl.textContent : "").replace(/\s+/g, " ").trim() || "Search By Car";
    const params = new URLSearchParams();
    params.set("heading", heading);
    const href = `/widgets/vehicle-search.html?${params.toString().replace(/\+/g, "%20")}`;
    const link = document.createElement("a");
    link.href = href;
    link.textContent = href;
    const p = document.createElement("p");
    p.append(link);
    const cells = [[p]];
    const block = WebImporter.Blocks.createBlock(document, { name: "widget-vehicle-search", cells });
    element.replaceWith(block);
  }

  // tools/importer/parsers/carousel-banner.js
  function parse2(element, { document }) {
    const cells = [];
    const slides = [...element.querySelectorAll(".banner-items-element")].filter((slide) => !slide.classList.contains("slick-cloned"));
    slides.forEach((slide) => {
      const img = slide.querySelector("img");
      if (!img) return;
      const sourceLink = slide.querySelector("a[href]");
      let media = img;
      if (sourceLink && sourceLink.getAttribute("href") && sourceLink.getAttribute("href") !== "#") {
        const link = document.createElement("a");
        link.href = sourceLink.getAttribute("href");
        const title = (sourceLink.getAttribute("title") || "").trim();
        if (title) link.title = title;
        if (img.alt) img.alt = img.alt.trim();
        link.append(img);
        media = link;
      }
      cells.push([media, ""]);
    });
    const block = WebImporter.Blocks.createBlock(document, { name: "carousel-banner", cells });
    element.replaceWith(block);
  }

  // tools/importer/parsers/cards-product-slider.js
  function parse3(element, { document, params }) {
    const clean = (text) => (text || "").replace(/\s+/g, " ").trim();
    const sourceUrl = params && params.originalURL || "https://www.mpdonline.co.uk/";
    const absolute = (h) => {
      try {
        return h ? new URL(h, sourceUrl).href : "";
      } catch (e) {
        return h;
      }
    };
    const para = (...children) => {
      const p = document.createElement("p");
      children.forEach((c) => p.append(c));
      return p;
    };
    const cells = [];
    const products = [...element.querySelectorAll(".swiper-slide .product-outer")].filter((p) => !p.closest(".swiper-slide-duplicate"));
    products.forEach((product) => {
      var _a, _b;
      const nameLink = product.querySelector(".product-grid-name a[href]");
      const ctaSource = product.querySelector(".product-grid-add a[href]");
      const imgLink = product.querySelector(".product-grid-image > a[href]");
      const href = absolute(nameLink && nameLink.getAttribute("href") || ctaSource && ctaSource.getAttribute("href") || imgLink && imgLink.getAttribute("href") || "");
      const img = product.querySelector(".product-grid-image > a img, .product-grid-image > img");
      const imageCell = img ? [img] : [""];
      const body = [];
      const name = clean(nameLink ? nameLink.textContent : img && img.alt);
      if (name) {
        const strong = document.createElement("strong");
        if (href) {
          const a = document.createElement("a");
          a.href = href;
          a.textContent = name;
          strong.append(a);
        } else {
          strong.textContent = name;
        }
        body.push(para(strong));
      }
      const sku = clean((_a = product.querySelector(".product-grid-code")) == null ? void 0 : _a.textContent);
      if (sku) body.push(para(sku));
      const stock = clean((_b = product.querySelector(".product-grid-stock")) == null ? void 0 : _b.textContent);
      if (stock) body.push(para(stock));
      product.querySelectorAll(".product-grid-price .product-price, .product-grid-price .ex-vat-price").forEach((priceEl) => {
        const price = clean(priceEl.textContent);
        if (price) body.push(para(price));
      });
      if (href) {
        const cta = document.createElement("a");
        cta.href = href;
        cta.textContent = clean(ctaSource ? ctaSource.textContent : "") || "View Product";
        body.push(para(cta));
      }
      if (!img && !body.length) return;
      cells.push([imageCell, body.length ? body : ""]);
    });
    const block = WebImporter.Blocks.createBlock(document, { name: "cards-product-slider", cells });
    element.replaceWith(block);
  }

  // tools/importer/transformers/mpdonline-cleanup.js
  function transform(hookName, element, payload) {
    if (hookName === "beforeTransform") {
      WebImporter.DOMUtils.remove(element, [".slick-cloned"]);
      WebImporter.DOMUtils.remove(element, [
        "#consentmanagementmodal",
        ".consent-management-modal",
        ".modal",
        ".collection-modal-outer",
        "#please-wait",
        "#basket-prompt"
      ]);
      WebImporter.DOMUtils.remove(element, [".slick-arrow"]);
    }
    if (hookName === "afterTransform") {
      WebImporter.DOMUtils.remove(element, [
        "header",
        "footer",
        "footer.homepage-footer",
        "nav",
        ".header-content",
        ".header-strapline",
        ".mobile-menu-spacer"
      ]);
      WebImporter.DOMUtils.remove(element, [
        "script",
        "style",
        "noscript",
        "link",
        "iframe"
      ]);
      element.querySelectorAll(".site-index > .container").forEach((c) => {
        if (!c.textContent.trim() && !c.querySelector("img, picture, a, table, hr")) {
          c.remove();
        }
      });
      element.querySelectorAll(".panels-right > .panel").forEach((p) => {
        if (!p.textContent.trim() && !p.querySelector("img, picture, a")) p.remove();
      });
      element.querySelectorAll("[data-please-wait], [onclick]").forEach((el) => {
        el.removeAttribute("data-please-wait");
        el.removeAttribute("onclick");
      });
    }
  }

  // tools/importer/transformers/mpdonline-sections.js
  var MARKER = "data-excat-section-id";
  function findSection(root, section) {
    const selectors = Array.isArray(section.selector) ? section.selector : [section.selector];
    for (const sel of selectors) {
      if (!sel) continue;
      try {
        const el = root.querySelector(sel);
        if (el) return el;
      } catch (e) {
      }
    }
    return null;
  }
  function transform2(hookName, element, payload) {
    const sections = payload && payload.template && payload.template.sections;
    if (!sections || sections.length < 2) return;
    const document = element.ownerDocument || payload.document;
    if (hookName === "beforeTransform") {
      for (let i = sections.length - 1; i >= 0; i -= 1) {
        const section = sections[i];
        const el = findSection(element, section);
        if (!el || !el.parentNode) continue;
        if (i > 0 || section.style) {
          const hr = document.createElement("hr");
          if (section.style) hr.setAttribute(MARKER, section.id);
          if (i === 0) hr.setAttribute("data-excat-first", "true");
          el.parentNode.insertBefore(hr, el);
        }
      }
    }
    if (hookName === "afterTransform") {
      for (let i = sections.length - 1; i >= 0; i -= 1) {
        const section = sections[i];
        const marker = element.querySelector(`hr[${MARKER}="${section.id}"]`);
        if (section.style) {
          const meta = WebImporter.Blocks.createBlock(document, {
            name: "Section Metadata",
            cells: { style: section.style }
          });
          let anchor = null;
          if (marker) {
            let next = marker.nextElementSibling;
            while (next && next.tagName !== "HR") next = next.nextElementSibling;
            anchor = next;
            if (anchor) {
              anchor.parentNode.insertBefore(meta, anchor);
            } else {
              marker.parentNode.appendChild(meta);
            }
          } else {
            const el = findSection(element, section);
            if (el) el.after(meta);
          }
        }
        if (marker) {
          if (marker.hasAttribute("data-excat-first")) {
            marker.remove();
          } else {
            marker.removeAttribute(MARKER);
          }
        }
      }
    }
  }

  // tools/importer/transformers/mpdonline-page-corrections.js
  var CORRECTIONS = {
    // '<page URL: origin and path, no trailing slash, query or hash>': [(main, document) => { ... }],
    "https://www.mpdonline.co.uk": [
      // Describe the careers banner image (its link otherwise has no accessible name).
      (main) => main.querySelectorAll('a[href*="motorpartsdirect.careers"] img').forEach((img) => {
        if (/MPD%20Careers\.png$|MPD Careers\.png$/i.test(img.getAttribute("src") || "")) {
          img.setAttribute("alt", "Careers at MPD: Recognising Talent. Creating Opportunities. Building Careers. Find out more");
        }
      })
    ]
  };
  var FRAGMENT_CORRECTIONS = {
    // '<fragment document path, e.g. fragments/authors/jane-doe>': [(fragment, document) => { ... }],
  };
  var pageKey = (u) => {
    try {
      const { origin, pathname } = new URL(u);
      return `${origin}${pathname.replace(/\/$/, "")}`;
    } catch (e) {
      return u;
    }
  };
  var fragmentKey = (p) => String(p).replace(/\\/g, "/").replace(/\.plain\.html$/, "").split("/").reduce((parts, part) => {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
    return parts;
  }, []).join("/");
  function applyCorrections(element, payload, pageCorrections, fragmentCorrections) {
    const { document, params } = payload || {};
    if (!document || !params) return;
    if (element === document.body) {
      if (!params.originalURL) return;
      (pageCorrections[pageKey(params.originalURL)] || []).forEach((fix) => fix(element, document));
      return;
    }
    const fragment = (params.fragments || []).find((f) => f.element === element);
    if (!fragment || typeof fragment.path !== "string") return;
    (fragmentCorrections[fragmentKey(fragment.path)] || []).forEach((fix) => fix(element, document));
  }
  function transform3(hookName, element, payload) {
    if (hookName !== "afterTransform") return;
    applyCorrections(element, payload, CORRECTIONS, FRAGMENT_CORRECTIONS);
  }

  // tools/importer/import-home.js
  var PAGE_TEMPLATE = {
    "name": "home",
    "urls": [
      "https://www.mpdonline.co.uk/"
    ],
    "representativeUrl": "https://www.mpdonline.co.uk/",
    "description": "MPD Online home page: vehicle search with promo banner slider, careers banner, best-seller product slider",
    "blocks": [
      {
        "name": "widget-vehicle-search",
        "instances": [
          ".vrm-and-banner .vrm-inner",
          ".vrm-inner"
        ]
      },
      {
        "name": "carousel-banner",
        "instances": [
          ".panels-right .banner-container",
          ".banner-container"
        ]
      },
      {
        "name": "cards-product-slider",
        "instances": [
          ".product-swiper.promoted-badge-unique-1",
          ".best-sellers-container .product-swiper"
        ]
      }
    ],
    "urlPattern": "/",
    "sections": [
      {
        "id": "section-1",
        "name": "Vehicle search and promo banner",
        "selector": [
          ".site-index > .vrm-backdrop",
          ".vrm-backdrop"
        ],
        "style": "split",
        "blocks": [
          "widget-vehicle-search",
          "carousel-banner"
        ],
        "defaultContent": []
      },
      {
        "id": "section-2",
        "name": "Careers banner",
        "selector": [
          ".site-index > .container:has(> .homepage-page-element)",
          "body > div.site-index > div.container:nth-of-type(4)"
        ],
        "style": null,
        "blocks": [],
        "defaultContent": [
          ".homepage-page-element"
        ]
      },
      {
        "id": "section-3",
        "name": "Current Best Sellers",
        "selector": [
          ".site-index > .best-sellers-container",
          ".best-sellers-container"
        ],
        "style": null,
        "blocks": [
          "cards-product-slider"
        ],
        "defaultContent": [
          "h3.best-sellers-header"
        ]
      }
    ]
  };
  var parsers = {
    "widget-vehicle-search": parse,
    "carousel-banner": parse2,
    "cards-product-slider": parse3
  };
  var sectionTransformers = [transform2];
  var fragmentTransformers = [];
  var lateTransformers = [...sectionTransformers, ...fragmentTransformers];
  var correctionTransformers = [transform3];
  var transformers = [transform, ...lateTransformers, ...correctionTransformers];
  var earlyTransformers = transformers.filter((fn) => !lateTransformers.includes(fn));
  var CATALOG = Boolean(PAGE_TEMPLATE.pageCleanup || PAGE_TEMPLATE.blocks.some((b) => b.pageInstances));
  function executeTransformers(hookName, element, payload, list = transformers) {
    var _a, _b;
    const enhancedPayload = __spreadProps(__spreadValues({}, payload), { template: ((_b = (_a = payload.params) == null ? void 0 : _a.targets) == null ? void 0 : _b.template) || PAGE_TEMPLATE });
    list.forEach((fn) => {
      try {
        fn(hookName, element, enhancedPayload);
      } catch (e) {
        console.error(`Transformer failed at ${hookName}:`, e);
      }
    });
  }
  function findBlocksOnPage(document, template, url) {
    const pageBlocks = [];
    const pageKey2 = (u) => {
      try {
        const { origin, pathname } = new URL(u);
        return `${origin}${pathname.replace(/\/$/, "")}`;
      } catch (e) {
        return u;
      }
    };
    const key = pageKey2(url);
    const claim = (blockDef, selector) => {
      let matches = [];
      try {
        matches = document.querySelectorAll(selector);
      } catch (e) {
        return;
      }
      matches.forEach((element) => {
        if (pageBlocks.some((b) => b.element === element || b.element.contains(element) || element.contains(b.element))) return;
        pageBlocks.push({ name: blockDef.name, selector, element });
      });
    };
    template.blocks.forEach((blockDef) => {
      const entry = Object.entries(blockDef.pageInstances || {}).find(([u]) => pageKey2(u) === key);
      (entry ? entry[1] : []).forEach((selector) => claim(blockDef, selector));
    });
    template.blocks.forEach((blockDef) => (blockDef.instances || []).forEach((selector) => claim(blockDef, selector)));
    return pageBlocks;
  }
  function markPageTargets(payload) {
    const { document, params } = payload;
    executeTransformers("beforeTransform", document.body, payload, earlyTransformers);
    const blocks = findBlocksOnPage(document, PAGE_TEMPLATE, params.originalURL).map(({ name, selector, element }, i) => {
      element.setAttribute("data-excat-block", String(i));
      return { name, selector };
    });
    const sections = (PAGE_TEMPLATE.sections || []).map((section, i) => {
      const target = (section.selector || []).map((s) => {
        try {
          return document.querySelector(s);
        } catch (e) {
          return null;
        }
      }).find(Boolean);
      if (!target) return section;
      target.setAttribute("data-excat-section", String(i));
      return __spreadProps(__spreadValues({}, section), { selector: [`[data-excat-section="${i}"]`] });
    });
    params.targets = { blocks, template: __spreadProps(__spreadValues({}, PAGE_TEMPLATE), { sections }) };
  }
  var import_home_default = {
    preprocess: (payload) => {
      if (CATALOG) markPageTargets(payload);
    },
    transform: (payload) => {
      const { document, url, params } = payload;
      const main = document.body;
      params.fragments = [];
      if (!params.targets) markPageTargets(payload);
      const pageBlocks = params.targets.blocks.map((block, i) => __spreadProps(__spreadValues({}, block), { element: document.querySelector(`[data-excat-block="${i}"]`) })).filter((block) => block.element);
      executeTransformers("beforeTransform", main, __spreadProps(__spreadValues({}, payload), { pageBlocks }), lateTransformers);
      pageBlocks.forEach((block) => {
        if (!main.contains(block.element)) return;
        const parser = parsers[block.name];
        if (!parser) return;
        try {
          parser(block.element, { document, url, params });
        } catch (e) {
          console.error(`Failed to parse ${block.name} (${block.selector}):`, e);
        }
      });
      executeTransformers("afterTransform", main, payload);
      main.appendChild(document.createElement("hr"));
      WebImporter.rules.createMetadata(main, document);
      WebImporter.rules.transformBackgroundImages(main, document);
      WebImporter.rules.adjustImageUrls(main, url, params.originalURL);
      params.fragments.forEach(({ element }) => {
        executeTransformers("afterTransform", element, payload, earlyTransformers);
        WebImporter.rules.transformBackgroundImages(element, document);
        WebImporter.rules.adjustImageUrls(element, url, params.originalURL);
      });
      const rawPath = new URL(params.originalURL).pathname.replace(/\/$/, "").replace(/\.html?$/, "");
      const path = WebImporter.FileUtils.sanitizePath(rawPath === "" ? "/index" : rawPath);
      return [{
        element: main,
        path,
        report: { title: document.title, template: PAGE_TEMPLATE.name, blocks: pageBlocks.map((b) => b.name) }
      }, ...params.fragments];
    }
  };
  return __toCommonJS(import_home_exports);
})();
