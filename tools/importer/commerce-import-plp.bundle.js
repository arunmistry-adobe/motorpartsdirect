/* eslint-disable */
var CustomImportScript = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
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

  // tools/importer/commerce-import-plp.js
  var commerce_import_plp_exports = {};
  __export(commerce_import_plp_exports, {
    default: () => commerce_import_plp_default
  });
  var SELECTED_PLP_BLOCK = "product-list-page";
  var CATEGORY_FIELD_NAME = "urlPath";
  var CATEGORY_VALUE_OVERRIDES = {
    "/brandlist/gs-yuasa-0/car-batteries-bats-el": "car-parts/electrical/car-batteries"
  };
  var PAGE_SIZE = "18";
  var VEHICLE_SEARCH_DEFAULT_HEADING = "Select your vehicle";
  var clean = (text) => (text || "").replace(/\s+/g, " ").trim();
  function getSourcePath(url, params) {
    const source = params && params.originalURL || url;
    return new URL(source).pathname.replace(/\.html?$/i, "").replace(/\/+$/, "") || "/";
  }
  function getCategoryValue(sourcePath) {
    if (CATEGORY_VALUE_OVERRIDES[sourcePath]) return CATEGORY_VALUE_OVERRIDES[sourcePath];
    return sourcePath.replace(/^\/+/, "");
  }
  function toParagraphs(container, document) {
    if (!container) return [];
    const ps = [...container.querySelectorAll("p")].map((p) => clean(p.textContent)).filter(Boolean);
    const texts = ps.length ? ps : [clean(container.textContent)].filter(Boolean);
    return texts.map((t) => {
      const p = document.createElement("p");
      p.textContent = t;
      return p;
    });
  }
  function extractIntro(document) {
    const panel = document.querySelector("#main .panel.brand-page") || document.querySelector(".panel.brand-page");
    if (!panel) {
      console.warn("extractIntro: .panel.brand-page not found in document");
      return [];
    }
    const nodes = [];
    const titleEl = panel.querySelector(".panel-heading .panel-title, h1");
    const title = clean(titleEl && titleEl.textContent);
    if (title) {
      const h1 = document.createElement("h1");
      h1.textContent = title;
      nodes.push(h1);
    } else {
      console.warn("extractIntro: panel title not found");
    }
    const body = panel.querySelector(".panel-body");
    if (!body) {
      console.warn("extractIntro: .panel-body not found");
      return nodes;
    }
    nodes.push(...toParagraphs(body.querySelector(".row .col-md-8"), document));
    const rest = body.cloneNode(true);
    rest.querySelectorAll(".row, img, script, style").forEach((el) => el.remove());
    nodes.push(...toParagraphs(rest, document));
    return nodes;
  }
  function parseVehicleSearch(document) {
    const el = document.querySelector("#left .mam-mobile-vehicle-selector") || document.querySelector("#left #vrm-form") || document.querySelector("#left .car-select-form");
    if (!el) {
      console.warn("parseVehicleSearch: vehicle selector not found in #left");
      return null;
    }
    const scope = el.closest("#left") || el;
    const headingEl = scope.querySelector(".left-panel-header h4");
    const heading = clean(headingEl && headingEl.textContent) || VEHICLE_SEARCH_DEFAULT_HEADING;
    const params = new URLSearchParams();
    params.set("heading", heading);
    const href = `/widgets/vehicle-search.html?${params.toString().replace(/\+/g, "%20")}`;
    const link = document.createElement("a");
    link.href = href;
    link.textContent = href;
    const p = document.createElement("p");
    p.append(link);
    return WebImporter.DOMUtils.createTable([
      ["widget-vehicle-search"],
      [p]
    ], document);
  }
  function buildPlpBlock(document, categoryValue) {
    const hasGrid = document.querySelector("#product-results .products-output, #product-results");
    if (!hasGrid) {
      console.warn("buildPlpBlock: #product-results not found - building product-list-page anyway");
    }
    return WebImporter.DOMUtils.createTable([
      [SELECTED_PLP_BLOCK],
      [CATEGORY_FIELD_NAME, categoryValue],
      ["pageSize", PAGE_SIZE]
    ], document);
  }
  var commerce_import_plp_default = {
    transform({ document, url, html, params }) {
      const main = document.body;
      const sourcePath = getSourcePath(url, params);
      const introNodes = extractIntro(document);
      const vehicleSearch = parseVehicleSearch(document);
      const plpBlock = buildPlpBlock(document, getCategoryValue(sourcePath));
      main.innerHTML = "";
      if (introNodes.length) {
        const intro = document.createElement("div");
        introNodes.forEach((n) => intro.append(n));
        main.append(intro);
        main.append(document.createElement("hr"));
      }
      const listing = document.createElement("div");
      if (vehicleSearch) listing.append(vehicleSearch);
      if (plpBlock) listing.append(plpBlock);
      if (vehicleSearch && plpBlock) {
        listing.append(WebImporter.DOMUtils.createTable([
          ["Section Metadata"],
          ["style", "split"]
        ], document));
      }
      main.append(listing);
      WebImporter.rules.createMetadata(main, document);
      WebImporter.rules.transformBackgroundImages(main, document);
      WebImporter.rules.adjustImageUrls(main, url, params.originalURL);
      return [{
        element: main,
        path: WebImporter.FileUtils.sanitizePath(sourcePath),
        report: {
          plpBlock: SELECTED_PLP_BLOCK,
          urlPath: getCategoryValue(sourcePath),
          vehicleSearch: Boolean(vehicleSearch),
          introNodes: introNodes.length
        }
      }];
    }
  };
  return __toCommonJS(commerce_import_plp_exports);
})();
