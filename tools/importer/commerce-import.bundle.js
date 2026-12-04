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

  // tools/importer/commerce-import.js
  var commerce_import_exports = {};
  __export(commerce_import_exports, {
    default: () => commerce_import_default
  });
  var SELECTED_PDP_BLOCK = "product-details";
  var SKU_FIELD_NAME = "defaultSku";
  var SKU_FIELD_TYPE = "text";
  var PRODUCT_PAGE_MODEL = "per-url";
  var USE_PRODUCT_LINK_PATH = true;
  var USES_URL_KEY_LOOKUP = false;
  var STORE_ROOT = "";
  var sanitizeName = (name) => name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  var clean = (text) => (text || "").replace(/\s+/g, " ").trim();
  function isProductType(type) {
    if (Array.isArray(type)) return type.some((t) => String(t).toLowerCase() === "product");
    return String(type || "").toLowerCase() === "product";
  }
  function findProductSku(node) {
    if (!node || typeof node !== "object") return "";
    if (Array.isArray(node)) {
      for (const item of node) {
        const sku = findProductSku(item);
        if (sku) return sku;
      }
      return "";
    }
    if (isProductType(node["@type"]) && node.sku) return clean(String(node.sku));
    if (node["@graph"]) return findProductSku(node["@graph"]);
    return "";
  }
  function readJsonLdProductSku(document) {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const script of scripts) {
      try {
        const sku = findProductSku(JSON.parse(script.textContent));
        if (sku) return sku;
      } catch (e) {
        console.warn("readJsonLdProductSku: invalid JSON-LD block skipped");
      }
    }
    return "";
  }
  function getSourcePath(url, params) {
    const source = params && params.originalURL || url;
    return new URL(source).pathname.replace(/\.html?$/i, "").replace(/\/+$/, "") || "/";
  }
  function extractPageSku(document, sourcePath) {
    const parts = sourcePath.split("/").filter(Boolean);
    const rootIdx = parts.findIndex((p) => p === "product" || p === "products");
    if (rootIdx !== -1 && parts.length - rootIdx - 1 >= 2) {
      return decodeURIComponent(parts[parts.length - 1]);
    }
    const dataEl = document.querySelector("#main .product-page [data-sku], #main .product-page [data-product-sku], #main .product-page [data-product-id]");
    if (dataEl) {
      const v = dataEl.getAttribute("data-sku") || dataEl.getAttribute("data-product-sku") || dataEl.getAttribute("data-product-id");
      if (clean(v)) return clean(v);
    }
    const codeEl = document.querySelector("#main .product-page-details .product-code");
    const m = clean(codeEl && codeEl.textContent).match(/(?:product code|sku|item #|model)\s*:?\s*(\S+)/i);
    if (m) return m[1];
    return "";
  }
  function extractNotice(document) {
    const el = document.querySelector("#main .product-page-details .product-undeliverable");
    if (!el) {
      console.warn("extractNotice: .product-undeliverable not found - no notice section");
      return null;
    }
    const text = clean(el.textContent);
    if (!text) return null;
    const p = document.createElement("p");
    p.textContent = text;
    return p;
  }
  function buildPdpBlock(document, pageSku) {
    if (!document.querySelector("#main .product-page-main")) {
      console.warn("buildPdpBlock: #main .product-page-main not found - building product-details anyway");
    }
    const value = SKU_FIELD_TYPE === "reference" ? "" : pageSku;
    return WebImporter.DOMUtils.createTable([
      [SELECTED_PDP_BLOCK],
      [SKU_FIELD_NAME, value]
    ], document);
  }
  function getMeta(document, selector) {
    const el = document.querySelector(selector);
    return clean(el && el.getAttribute("content"));
  }
  function getTitle(document) {
    var _a, _b;
    return getMeta(document, 'meta[property="og:title"]') || clean((_a = document.querySelector("#main h1.product-name")) == null ? void 0 : _a.textContent) || clean((_b = document.querySelector("title")) == null ? void 0 : _b.textContent);
  }
  var commerce_import_default = {
    // <script> tags (including JSON-LD) are stripped before transform() - read Product.sku here.
    preprocess({ document, params }) {
      if (params) params.commerce = { sku: readJsonLdProductSku(document) };
    },
    transform({ document, url, html, params }) {
      const main = document.body;
      const sourcePath = getSourcePath(url, params);
      const pageSku = params && params.commerce && params.commerce.sku || extractPageSku(document, sourcePath);
      if (!pageSku) throw new Error(`Unable to resolve product SKU for ${url}`);
      const notice = extractNotice(document);
      const pdpBlock = buildPdpBlock(document, pageSku);
      const title = getTitle(document);
      const description = getMeta(document, 'meta[name="description"]');
      main.innerHTML = "";
      if (notice) {
        const noticeSection = document.createElement("div");
        noticeSection.append(notice);
        main.append(noticeSection);
        main.append(document.createElement("hr"));
      }
      const commerceSection = document.createElement("div");
      commerceSection.append(pdpBlock);
      main.append(commerceSection);
      main.append(document.createElement("hr"));
      const metadataRows = [["Metadata"]];
      if (title) metadataRows.push(["Title", title]);
      if (description) metadataRows.push(["Description", description]);
      metadataRows.push(["sku", pageSku]);
      const metadataSection = document.createElement("div");
      metadataSection.append(WebImporter.DOMUtils.createTable(metadataRows, document));
      main.append(metadataSection);
      const slugParts = sourcePath.split("/").filter(Boolean);
      const productsIdx = slugParts.indexOf("products");
      let urlKey;
      if (productsIdx !== -1 && slugParts[productsIdx + 1]) urlKey = slugParts[productsIdx + 1];
      else if (slugParts.length >= 2) urlKey = slugParts[slugParts.length - 2];
      else urlKey = slugParts[slugParts.length - 1];
      const productLinkPath = USES_URL_KEY_LOOKUP ? `${STORE_ROOT}/products/${sanitizeName(urlKey)}` : `${STORE_ROOT}/products/${sanitizeName(urlKey)}/${sanitizeName(pageSku)}`;
      const usesProductLink = PRODUCT_PAGE_MODEL === "hybrid" || USE_PRODUCT_LINK_PATH;
      const rawPath = usesProductLink ? productLinkPath : sourcePath;
      return [{
        element: main,
        path: WebImporter.FileUtils.sanitizePath(rawPath),
        report: {
          pdpBlock: SELECTED_PDP_BLOCK,
          sku: pageSku,
          skuSource: params && params.commerce && params.commerce.sku ? "json-ld" : "fallback",
          notice: Boolean(notice)
        }
      }];
    }
  };
  return __toCommonJS(commerce_import_exports);
})();
