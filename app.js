/* Border Worker WFR fundraising page.
   Loads data/config.json, data/orgs.json and the published "By Org" CSV,
   then draws the totals, the organization blocks and the progress bars.
   No libraries, no build step. */

"use strict";

const CONFIG_URL = "data/config.json";
const ORGS_URL = "data/orgs.json";

const FALLBACK_TEXT = "Progress totals are not available right now.";
const NO_LINK_TEXT = "Donation link coming soon.";
const NEW_TAB = " (opens in a new tab)";

// Columns the page needs. Other columns in the sheet are ignored.
const REQUIRED_COLUMNS = ["Organization", "Participants", "Goal", "Raised", "Donate link", "Show on site"];

const HEIGHT_MESSAGE = "borderlandswfr:height";

const wholeDollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const exactDollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/* ---------- Formatting ---------- */

// $100 stays "$100"; $402.14 stays "$402.14".
function formatMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return Number.isInteger(n) ? wholeDollars.format(n) : exactDollars.format(n);
}

function percentOf(raised, goal) {
  return goal > 0 ? (raised / goal) * 100 : 0;
}

// Never rounds up to 100% before the goal is actually met.
function formatPercent(pct) {
  if (pct > 0 && pct < 1) return "Under 1%";
  return (pct < 100 ? Math.floor(pct) : Math.round(pct)) + "%";
}

function plural(n, one, many) {
  return n === 1 ? one : many;
}

// "Border Angels" -> "Border Angels’", "Salvavision" -> "Salvavision’s"
function possessive(name) {
  return /s$/i.test(name) ? name + "’" : name + "’s";
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// Only https links are used, so a bad paste in the sheet can't become a
// javascript: link or send people to an unencrypted page.
function safeUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(String(value).trim());
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/* ---------- CSV ---------- */

// Handles quoted fields such as "$10,569.02" and doubled quotes inside them.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

// "$10,569.02" -> 10569.02, "-" or blank -> 0. Anything unreadable is logged and counted as 0.
function parseAmount(value, rowName, column) {
  const v = String(value == null ? "" : value).trim();
  if (v === "" || /^[-\u2013\u2014]$/.test(v)) return 0;
  const n = Number(v.replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n)) {
    console.warn(`Could not read "${v}" in column "${column}" for "${rowName}". Counting it as 0.`);
    return 0;
  }
  return n;
}

function parseBool(value) {
  return String(value == null ? "" : value).trim().toUpperCase() === "TRUE";
}

function readSheet(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("The CSV has no data rows.");

  const header = rows[0].map((h) => h.trim());
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error("The CSV is missing these columns: " + missing.join(", "));

  const records = rows.slice(1).map((r) => {
    const get = (column) => {
      const i = header.indexOf(column);
      return i === -1 || r[i] == null ? "" : r[i].trim();
    };
    const name = get("Organization");
    return {
      name,
      recert: parseAmount(get("Recert"), name, "Recert"),
      newCert: parseAmount(get("Hybrid WFR"), name, "Hybrid WFR"),
      participants: parseAmount(get("Participants"), name, "Participants"),
      goal: parseAmount(get("Goal"), name, "Goal"),
      raised: parseAmount(get("Raised"), name, "Raised"),
      donateLink: get("Donate link"),
      show: parseBool(get("Show on site")),
    };
  });

  const isTotal = (r) => r.name.toLowerCase() === "total";
  return {
    shown: records.filter((r) => r.name && r.show && !isTotal(r)),
    totalRow: records.find(isTotal) || null,
  };
}

/* ---------- Loading ---------- */

async function fetchText(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`);
  return res.text();
}

async function fetchJson(url) {
  return JSON.parse(await fetchText(url));
}

/* ---------- DOM helpers ---------- */

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children || [])) {
    if (child != null) node.append(child);
  }
  return node;
}

// Every outside link opens in a new tab and says so to screen readers.
function externalLink(href, text, className) {
  return el("a", { href, class: className, target: "_blank", rel: "noopener noreferrer" }, [
    text,
    el("span", { class: "visually-hidden", text: NEW_TAB }),
  ]);
}

function progressBar(raised, goal, label, large) {
  const pct = percentOf(raised, goal);
  const max = Math.max(0, Math.round(goal));
  const bar = el("div", {
    class: large ? "bar bar--large" : "bar",
    role: "progressbar",
    "aria-label": label,
    "aria-valuemin": "0",
    "aria-valuemax": String(max),
    "aria-valuenow": String(Math.min(Math.max(0, Math.round(raised)), max)),
    "aria-valuetext": `${wholeDollars.format(raised)} raised of ${wholeDollars.format(goal)}, ${formatPercent(pct)}`,
  });
  const fill = el("div", { class: "bar-fill" });
  // Bar width stops at 100%; the printed percent shows the real number.
  fill.style.setProperty("--fill", String(Math.min(Math.max(pct, 0), 100) / 100));
  bar.append(fill);
  return bar;
}

// Bars fill once after they are on the page. With prefers-reduced-motion
// set, the CSS turns the transition off and they appear filled.
function fillBars() {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.querySelectorAll(".bar-fill").forEach((f) => f.classList.add("is-filled"));
    });
  });
}

/* ---------- Rendering ---------- */

function applyConfig(config) {
  document.querySelectorAll("[data-config]").forEach((node) => {
    const value = node.dataset.config
      .split(".")
      .reduce((obj, key) => (obj == null ? undefined : obj[key]), config);
    if (value == null || value === "") return;
    node.textContent = node.dataset.format === "money" ? formatMoney(value) : String(value);
    if (node.tagName === "A" && node.dataset.config === "contactEmail") {
      node.href = "mailto:" + value;
    }
  });
}

// Puts the heroPhoto from config.json behind the title. Only plain paths
// inside this site are accepted (for example assets/photos/hero.jpg).
function applyHeroPhoto(config) {
  const path = config && typeof config.heroPhoto === "string" ? config.heroPhoto.trim() : "";
  if (!path) return;
  if (!/^[\w./-]+$/.test(path) || path.includes("..")) {
    console.warn(`heroPhoto in config.json should be a path like assets/photos/hero.jpg, not "${path}".`);
    return;
  }
  const img = new Image();
  img.onload = () => {
    document.querySelector(".hero-bg").style.backgroundImage = `url("${path}")`;
    document.querySelector(".hero").classList.add("has-photo");
  };
  img.onerror = () => console.warn(`The hero photo did not load: ${path}`);
  img.src = path;
}

function renderTotal(rows) {
  const box = document.getElementById("total-progress");
  if (!rows) {
    box.replaceChildren(el("p", { class: "unavailable", text: FALLBACK_TEXT }));
    return;
  }
  const goal = rows.reduce((sum, r) => sum + r.goal, 0);
  const raised = rows.reduce((sum, r) => sum + r.raised, 0);
  const volunteers = rows.reduce((sum, r) => sum + r.participants, 0);
  const orgCount = rows.length;

  box.replaceChildren(
    el("p", {
      class: "total-amount",
      text: `${wholeDollars.format(raised)} raised of ${wholeDollars.format(goal)} needed`,
    }),
    progressBar(raised, goal, "Combined progress for all organizations", true),
    el("p", { class: "pct", text: `${formatPercent(percentOf(raised, goal))} funded` }),
    el("p", {
      class: "total-meta",
      text: `${volunteers} ${plural(volunteers, "volunteer", "volunteers")} from ${orgCount} ${plural(orgCount, "organization", "organizations")}.`,
    })
  );
}

function logoBox(org) {
  const box = el("div", { class: "logo-box" });
  const showName = () => {
    box.classList.add("logo-box--text");
    box.style.backgroundColor = "";
    // The name is already in the heading next to it, so screen readers skip this copy.
    box.replaceChildren(el("span", { "aria-hidden": "true", text: org.name }));
  };
  if (!org.logo) {
    showName();
    return box;
  }
  if (org.logoBackground) box.style.backgroundColor = org.logoBackground;
  const img = el("img", { src: org.logo, alt: `${org.name} logo`, decoding: "async" });
  img.addEventListener("error", () => {
    console.warn(`Logo for "${org.name}" did not load (${org.logo}). Showing the name instead.`);
    showName();
  });
  box.append(img);
  return box;
}

function aboutBlock(org, headingId) {
  const website = safeUrl(org.website);
  if (org.website && !website) console.warn(`Website for "${org.name}" is not an https link: ${org.website}`);
  return el("div", { class: "org-about" }, [
    logoBox(org),
    el("div", { class: "org-text" }, [
      el("h3", { id: headingId, text: org.name }),
      org.description ? el("p", { text: org.description }) : null,
      website ? externalLink(website, org.linkText || `Visit ${possessive(org.name)} website`) : null,
    ]),
  ]);
}

function progressBlock(org, row) {
  const block = el("div", { class: "org-progress" });
  if (!row) {
    block.append(el("p", { class: "unavailable", text: FALLBACK_TEXT }));
    return block;
  }
  block.append(
    el("p", {
      class: "org-raised",
      text: `${org.name} has raised ${wholeDollars.format(row.raised)} of ${wholeDollars.format(row.goal)}`,
    }),
    progressBar(row.raised, row.goal, `${org.name} funding progress`),
    el("p", { class: "pct", text: `${formatPercent(percentOf(row.raised, row.goal))} funded` })
  );
  const donate = safeUrl(row.donateLink);
  if (donate) {
    block.append(externalLink(donate, `Donate to ${org.name}`, "button"));
  } else {
    console.warn(
      row.donateLink
        ? `Donate link for "${org.name}" is not an https link: ${row.donateLink}`
        : `No donate link in the sheet for "${org.name}".`
    );
    block.append(el("p", { class: "no-link", text: NO_LINK_TEXT }));
  }
  return block;
}

function orgCard(org, row, withProgress) {
  const id = "org-" + slug(org.name);
  return el("article", { class: withProgress ? "org" : "org partner", "aria-labelledby": id }, [
    aboutBlock(org, id),
    withProgress ? progressBlock(org, row) : null,
  ]);
}

// Sheet loaded: its "Show on site" column decides who gets a progress block.
// Sheet failed: the "fundraiser" flag in orgs.json decides, so the layout stays right.
function renderOrgs(orgs, rows) {
  const grid = document.getElementById("org-grid");
  const partnerGrid = document.getElementById("partner-grid");
  const fundraisers = [];
  const partners = [];

  if (rows) {
    const byName = new Map(rows.map((r) => [r.name, r]));
    for (const org of orgs) {
      const row = byName.get(org.name);
      if (row) {
        fundraisers.push(orgCard(org, row, true));
        byName.delete(org.name);
      } else {
        partners.push(orgCard(org, null, false));
      }
    }
    // A shown row with no entry in orgs.json still appears, with its name only.
    for (const row of byName.values()) {
      console.warn(`"${row.name}" is shown in the sheet but has no entry in orgs.json. Check the spelling.`);
      fundraisers.push(orgCard({ name: row.name }, row, true));
    }
  } else {
    for (const org of orgs) {
      if (org.fundraiser) fundraisers.push(orgCard(org, null, true));
      else partners.push(orgCard(org, null, false));
    }
  }

  if (fundraisers.length) grid.replaceChildren(...fundraisers);
  else grid.replaceChildren(el("p", { class: "unavailable", text: "Organization details are not available right now." }));

  partnerGrid.replaceChildren(...partners);
  document.getElementById("partners").hidden = partners.length === 0;
}

// The description's volunteer counts come from config.json. Warn if they drift from the sheet.
function checkVolunteerCounts(config, totalRow) {
  if (!config || !config.volunteers || !totalRow) return;
  const { recertifying, newCertification } = config.volunteers;
  if (totalRow.recert !== recertifying || totalRow.newCert !== newCertification) {
    console.warn(
      `config.json says ${recertifying} recertifying and ${newCertification} new, ` +
        `but the sheet's Total row says ${totalRow.recert} and ${totalRow.newCert}.`
    );
  }
}

/* ---------- Embedding ---------- */

// When the page runs inside a partner's iframe, tell the parent page how tall it is.
// embed.html listens for this message and resizes the iframe.
function reportHeight() {
  if (window.parent === window) return;
  document.documentElement.classList.add("in-frame");
  const page = document.querySelector(".page");
  let last = 0;
  const send = () => {
    const height = Math.ceil(page.getBoundingClientRect().height);
    if (height !== last) {
      last = height;
      window.parent.postMessage({ type: HEIGHT_MESSAGE, height }, "*");
    }
  };
  if ("ResizeObserver" in window) new ResizeObserver(send).observe(page);
  window.addEventListener("load", send);
  send();
}

/* ---------- Start ---------- */

async function main() {
  reportHeight();

  const [configResult, orgsResult] = await Promise.allSettled([fetchJson(CONFIG_URL), fetchJson(ORGS_URL)]);

  let config = null;
  if (configResult.status === "fulfilled") {
    config = configResult.value;
    applyConfig(config);
    applyHeroPhoto(config);
  } else {
    console.error("Could not load data/config.json.", configResult.reason);
  }

  let orgs = [];
  if (orgsResult.status === "fulfilled") {
    orgs = Array.isArray(orgsResult.value.organizations) ? orgsResult.value.organizations : [];
  } else {
    console.error("Could not load data/orgs.json.", orgsResult.reason);
  }

  let rows = null;
  try {
    if (!config || !config.csvUrl) throw new Error("No csvUrl in data/config.json.");
    const sheet = readSheet(await fetchText(config.csvUrl));
    if (!sheet.shown.length) throw new Error('No rows in the sheet have "Show on site" set to TRUE.');
    rows = sheet.shown;
    checkVolunteerCounts(config, sheet.totalRow);
  } catch (err) {
    console.error("Progress totals could not be loaded.", err);
  }

  renderTotal(rows);
  renderOrgs(orgs, rows);
  fillBars();
}

main();
