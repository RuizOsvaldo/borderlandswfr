/* Borderlands WFR Training fundraising page.
   Loads data/config.json, data/orgs.json, data/resources.json, data/news.json
   and the published "By Org" CSV, then draws the "Why this training matters"
   cards, the totals, the organization blocks, the progress bars and the news row.
   No libraries, no build step. */

"use strict";

const CONFIG_URL = "data/config.json";
const ORGS_URL = "data/orgs.json";
const NEWS_URL = "data/news.json";
const RESOURCES_URL = "data/resources.json";

const FALLBACK_TEXT = "Progress totals are not available right now.";
const NO_LINK_TEXT = "Donation link coming soon.";
const NEW_TAB = " (opens in a new tab)";

// Columns the page needs. Other columns in the sheet are ignored.
const REQUIRED_COLUMNS = ["Organization", "Goal", "Raised", "Donate link", "Show on site"];

const HEIGHT_MESSAGE = "borderlandswfr:height";

// How fast the news row moves on its own, in pixels per second.
const NEWS_SPEED = 30;
// After a finger lets go of the news row, wait this long before it moves again.
const NEWS_TOUCH_RESUME_MS = 3000;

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
// Dates are stored as YYYY-MM-DD and read as calendar dates, so the time zone
// of the visitor never moves them a day.
const newsDate = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/* ---------- Formatting ---------- */

// $100 stays "$100"; $388.86 stays "$388.86".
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

// Reads enrollment from config.json, the only source of volunteer counts, and adds
// up each row and the overall totals. Returns null, with a console note, if any
// count is unusable, so the page never shows a total that leaves someone out.
function readEnrollment(config) {
  const list = config && config.enrollment;
  const isCount = (n) => Number.isInteger(n) && n >= 0;
  const isValid = (r) => r && typeof r.organization === "string" && r.organization && isCount(r.new) && isCount(r.recert);
  if (!Array.isArray(list) || !list.length || !list.every(isValid)) {
    console.error("enrollment in data/config.json needs an organization and whole numbers for new and recert in every row.");
    return null;
  }
  const rows = list.map((r) => ({ organization: r.organization, new: r.new, recert: r.recert, total: r.new + r.recert }));
  const sum = (key) => rows.reduce((total, r) => total + r[key], 0);
  return { rows, new: sum("new"), recert: sum("recert"), total: sum("total") };
}

// Fills the description's current numbers: the enrollment totals, what those seats
// cost, and what is left to raise after each volunteer pays their share.
function renderEnrollmentSummary(enrollment, config) {
  const fullCost =
    enrollment.recert * config.seatCost.recertification + enrollment.new * config.seatCost.newCertification;
  const values = { ...enrollment, fullCost, leftToRaise: fullCost - enrollment.total * config.participantShare };
  const summary = document.getElementById("enrollment-summary");
  summary.querySelectorAll("[data-enrollment]").forEach((node) => {
    const value = values[node.dataset.enrollment];
    node.textContent = node.dataset.format === "whole" ? wholeDollars.format(value) : String(value);
  });
  summary.hidden = false;
}

// One row per enrollment entry, in the order listed, and a totals row at the bottom.
function renderEnrollmentTable(enrollment) {
  const table = document.getElementById("enrollment-table");
  const tableRow = (label, counts) =>
    el("tr", {}, [
      el("th", { scope: "row", text: label }),
      ...[counts.new, counts.recert, counts.total].map((n) => el("td", { text: String(n) })),
    ]);
  table.tBodies[0].replaceChildren(...enrollment.rows.map((r) => tableRow(r.organization, r)));
  table.tFoot.replaceChildren(tableRow("Total", enrollment));
  table.hidden = false;
}

// Plain paths to files on this site only, for example assets/photos/hero.jpg.
function isLocalPath(path) {
  return /^[\w./-]+$/.test(path) && !path.includes("..");
}

// Puts the heroPhoto from config.json behind the title.
function applyHeroPhoto(config) {
  const path = config && typeof config.heroPhoto === "string" ? config.heroPhoto.trim() : "";
  if (!path) return;
  if (!isLocalPath(path)) {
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

// The total box uses the goal (totalGoal) and volunteer count (enrollment) from
// config.json, and the raised amount from the sheet's "Total" row. The organization
// count is the number of organizations in orgs.json, the same list shown near the
// bottom of the page.
function renderTotal(sheet, config, orgCount, enrollment) {
  const box = document.getElementById("total-progress");
  const unavailable = () => box.replaceChildren(el("p", { class: "unavailable", text: FALLBACK_TEXT }));

  if (!sheet) return unavailable();
  if (!sheet.totalRow) {
    console.error('The sheet has no row named "Total", so the combined total can\'t be shown.');
    return unavailable();
  }
  const goal = Number(config && config.totalGoal);
  if (!Number.isFinite(goal) || goal <= 0) {
    console.error("totalGoal in data/config.json is missing or not a positive number.");
    return unavailable();
  }

  const raised = sheet.totalRow.raised;
  const parts = [
    el("p", {
      class: "total-amount",
      text: `${wholeDollars.format(raised)} raised of ${wholeDollars.format(goal)} needed`,
    }),
    progressBar(raised, goal, "Combined progress for all organizations", true),
    goalLine(goal, config.fullEnrollment),
    el("p", { class: "pct", text: `${formatPercent(percentOf(raised, goal))} funded` }),
    enrollment ? trainingLine(enrollment.total, orgCount) : null,
  ];
  box.replaceChildren(...parts.filter(Boolean));
}

// "57 volunteers from a coalition of 12 organizations are training this year."
function trainingLine(volunteers, orgCount) {
  const who = `${volunteers} ${plural(volunteers, "volunteer", "volunteers")}`;
  const from = orgCount > 0 ? ` from a coalition of ${orgCount} ${plural(orgCount, "organization", "organizations")}` : "";
  return el("p", {
    class: "total-meta",
    text: `${who}${from} ${volunteers === 1 ? "is" : "are"} training this year.`,
  });
}

// "Our goal of $33,668 covers full enrollment: 30 volunteers recertifying and
// 30 getting certified for the first time." Built from totalGoal and fullEnrollment
// in config.json. Left out, with a console note, if the counts are missing.
function goalLine(goal, enrollment) {
  const recert = Number(enrollment && enrollment.recert);
  const fresh = Number(enrollment && enrollment.new);
  if (!Number.isInteger(recert) || !Number.isInteger(fresh) || recert < 0 || fresh < 0) {
    console.warn("fullEnrollment in data/config.json needs whole numbers for recert and new. Skipping the goal line.");
    return null;
  }
  return el("p", {
    class: "total-meta total-goal",
    text:
      `Our goal of ${wholeDollars.format(goal)} covers full enrollment: ` +
      `${recert} ${plural(recert, "volunteer", "volunteers")} recertifying and ${fresh} getting certified for the first time.`,
  });
}

// Every organization in orgs.json, by name, sorted A to Z (ignoring a leading "The").
// Names link to the organization's website when one is confirmed.
function renderOrgList(orgs) {
  const list = document.getElementById("org-list");
  const sortKey = (name) => name.replace(/^the\s+/i, "");
  const sorted = [...orgs].sort((a, b) => sortKey(a.name).localeCompare(sortKey(b.name), "en", { sensitivity: "base" }));
  list.replaceChildren(
    ...sorted.map((org) => {
      const website = safeUrl(org.website);
      return el("li", {}, website ? externalLink(website, org.name) : org.name);
    })
  );
  document.getElementById("org-list-section").hidden = sorted.length === 0;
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

// "20 members are attending this year’s training." Left out when the count is 0 or unknown.
function attendingLine(count) {
  if (!Number.isInteger(count) || count <= 0) return null;
  return el("p", { class: "org-attending" }, [
    el("strong", { text: String(count) }),
    ` ${plural(count, "member", "members")} ${count === 1 ? "is" : "are"} attending this year’s training.`,
  ]);
}

// "Fiscally sponsored by Weaving Earth." with a link to the sponsor's page about the organization.
function sponsorLine(sponsor) {
  if (!sponsor) return null;
  const url = safeUrl(sponsor.url);
  if (!sponsor.name || !url) {
    console.warn(`fiscalSponsor needs a name and an https link: ${JSON.stringify(sponsor)}`);
    return null;
  }
  return el("p", { class: "org-sponsor" }, ["Fiscally sponsored by ", externalLink(url, sponsor.name), "."]);
}

function aboutBlock(org, headingId, attending) {
  const website = safeUrl(org.website);
  if (org.website && !website) console.warn(`Website for "${org.name}" is not an https link: ${org.website}`);
  return el("div", { class: "org-about" }, [
    logoBox(org),
    el("div", { class: "org-text" }, [
      el("h3", { id: headingId, text: org.name }),
      org.description ? el("p", { text: org.description }) : null,
      sponsorLine(org.fiscalSponsor),
      attendingLine(attending),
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

function orgCardOf(org, row, withProgress, attending) {
  const id = "org-" + slug(org.name);
  return el("article", { class: withProgress ? "org" : "org partner", "aria-labelledby": id }, [
    aboutBlock(org, id, attending),
    withProgress ? progressBlock(org, row) : null,
  ]);
}

// Sheet loaded: its "Show on site" column decides who gets a progress block.
// Sheet failed: the "fundraiser" flag in orgs.json decides, so the layout stays right.
// listOnly organizations only appear in the name list, unless the sheet shows them;
// then they get a progress block with their name and website, but no logo or description.
// Members attending come from enrollment in config.json, matched by name.
function renderOrgs(orgs, rows, enrollment) {
  const grid = document.getElementById("org-grid");
  const partnerGrid = document.getElementById("partner-grid");
  const fundraisers = [];
  const partners = [];
  const nameAndLinkOnly = (org) => ({ name: org.name, website: org.website, linkText: org.linkText });
  const attending = new Map((enrollment ? enrollment.rows : []).map((r) => [r.organization, r.total]));
  const orgCard = (org, row, withProgress) => orgCardOf(org, row, withProgress, attending.get(org.name));

  if (rows) {
    const byName = new Map(rows.map((r) => [r.name, r]));
    for (const org of orgs) {
      const row = byName.get(org.name);
      if (row) {
        fundraisers.push(orgCard(org.listOnly ? nameAndLinkOnly(org) : org, row, true));
        byName.delete(org.name);
      } else if (!org.listOnly) {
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
      if (org.listOnly) continue;
      if (org.fundraiser) fundraisers.push(orgCard(org, null, true));
      else partners.push(orgCard(org, null, false));
    }
  }

  if (fundraisers.length) grid.replaceChildren(...fundraisers);
  else grid.replaceChildren(el("p", { class: "unavailable", text: "Organization details are not available right now." }));

  partnerGrid.replaceChildren(...partners);
  document.getElementById("partners").hidden = partners.length === 0;
}

/* ---------- Why this training matters ---------- */

// Cards from data/resources.json, in the order listed. A card needs a title,
// a description, link text and an https url; credit and graphic are optional.
function readResources(data) {
  const list = data && Array.isArray(data.resources) ? data.resources : [];
  const text = (v) => (typeof v === "string" ? v.trim() : "");
  const cards = [];
  list.forEach((r, i) => {
    const card = {
      title: text(r && r.title),
      credit: text(r && r.credit),
      description: text(r && r.description),
      linkText: text(r && r.linkText),
      url: safeUrl(r && r.url),
      graphic: text(r && r.graphic),
    };
    if (!card.title || !card.description || !card.linkText || !card.url) {
      console.error(`Card ${i + 1} in data/resources.json was skipped. It needs a title, a description, linkText and a url starting with https://.`);
      return;
    }
    if (card.graphic && !isLocalPath(card.graphic)) {
      console.warn(`The graphic for "${card.title}" should be a path like assets/graphics/map.svg, not "${card.graphic}". Showing no graphic.`);
      card.graphic = "";
    }
    cards.push(card);
  });
  return cards;
}

function resourceCard(card) {
  const graphic = card.graphic
    ? el("img", { class: "why-graphic", src: card.graphic, alt: "", width: "120", height: "90", decoding: "async" })
    : null;
  if (graphic) {
    graphic.addEventListener("error", () => {
      console.warn(`The graphic for "${card.title}" did not load (${card.graphic}).`);
      graphic.remove();
    });
  }
  return el("li", { class: "why-card" }, [
    graphic,
    el("h3", { text: card.title }),
    card.credit ? el("p", { class: "why-credit", text: card.credit }) : null,
    el("p", { class: "why-text", text: card.description }),
    // The hidden part tells screen reader users which card the link belongs to.
    el("a", { href: card.url, class: "why-link", target: "_blank", rel: "noopener noreferrer" }, [
      card.linkText,
      el("span", { class: "visually-hidden", text: `: ${card.title}${NEW_TAB}` }),
    ]),
  ]);
}

function renderResources(data) {
  const cards = readResources(data);
  if (cards.length === 0) return;
  document.getElementById("why-list").replaceChildren(...cards.map(resourceCard));
  document.getElementById("why").hidden = false;
}

/* ---------- In the news ---------- */

// "2026-09-21" becomes "September 21, 2026". Anything else returns null.
function formatNewsDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value == null ? "" : value).trim());
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (date.getUTCMonth() !== Number(m[2]) - 1) return null;
  return newsDate.format(date);
}

function readArticles(data) {
  const list = data && Array.isArray(data.articles) ? data.articles : [];
  const text = (v) => (typeof v === "string" ? v.trim() : "");
  const articles = [];
  list.forEach((a, i) => {
    const outlet = text(a && a.outlet);
    const headline = text(a && a.headline);
    const url = safeUrl(a && a.url);
    if (!outlet || !headline || !url) {
      console.error(`Article ${i + 1} in data/news.json was skipped. It needs an outlet, a headline and a url starting with https://.`);
      return;
    }
    const date = formatNewsDate(a.date);
    if (!date) console.warn(`Article ${i + 1} in data/news.json has no date in YYYY-MM-DD form, so none is shown.`);
    articles.push({ outlet, headline, url, isoDate: date ? a.date.trim() : null, date });
  });
  return articles;
}

function newsCard(article) {
  return el("li", { class: "news-card" }, [
    el("p", { class: "news-outlet", text: article.outlet }),
    article.date ? el("p", { class: "news-date" }, el("time", { datetime: article.isoDate, text: article.date })) : null,
    el("h3", { class: "news-headline", text: article.headline }),
    el("a", { href: article.url, class: "news-link", target: "_blank", rel: "noopener noreferrer" }, [
      "Read the article",
      el("span", { class: "visually-hidden", text: `: ${article.headline}, ${article.outlet}${NEW_TAB}` }),
    ]),
  ]);
}

function renderNews(data) {
  const section = document.getElementById("news");
  const track = document.getElementById("news-track");
  const articles = readArticles(data);
  if (articles.length === 0) return;
  track.replaceChildren(...articles.map(newsCard));
  section.hidden = false;
  newsScroller(section, document.getElementById("news-viewport"), track, document.getElementById("news-toggle"));
}

// Moves the news row slowly to the left and loops it. Copies of the cards
// follow the real ones; once the first card has moved past the screen edge,
// the row jumps back by exactly one set of cards each time it reaches the
// same spot in the copy, which looks seamless. The copies are hidden from
// screen readers and keyboards. Wide screens get as many copies as it takes
// to keep the row full to the right edge.
// The row stops while the mouse is over it, while a card has keyboard focus,
// while a finger is on it (and a few seconds after), while it is off screen,
// and when the visitor presses Pause. With prefers-reduced-motion it never
// moves on its own and the Pause button is hidden.
function newsScroller(section, viewport, track, button) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const originals = Array.from(track.children);
  const state = { paused: false, hover: false, focus: false, touch: false, onScreen: true };
  let copies = [];
  let setWidth = 0;
  let start = 0;
  let pos = 0;
  let last = 0;
  let frame = 0;
  let fingerDown = false;
  let touchTimer = 0;
  let lastWidth = 0;

  const moving = () =>
    setWidth > 0 && !state.paused && !state.hover && !state.focus && !state.touch && state.onScreen;

  function setLabel() {
    button.replaceChildren(state.paused ? "Play" : "Pause", el("span", { class: "visually-hidden", text: " scrolling news" }));
  }

  function step(now) {
    frame = 0;
    if (!moving()) return;
    const dt = last ? Math.min(now - last, 100) : 0;
    last = now;
    pos += (NEWS_SPEED * dt) / 1000;
    if (pos >= start + setWidth) pos -= setWidth;
    viewport.scrollLeft = pos;
    frame = requestAnimationFrame(step);
  }

  function update() {
    setLabel();
    if (moving()) {
      if (frame) return;
      // Start from wherever the row is now, for example after a swipe.
      pos = viewport.scrollLeft;
      if (pos >= start + setWidth) {
        pos -= setWidth;
        viewport.scrollLeft = pos;
      }
      last = 0;
      frame = requestAnimationFrame(step);
    } else if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  function setMode() {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    copies.forEach((c) => c.remove());
    copies = [];
    setWidth = 0;
    start = 0;
    // Move only when there is more to see than fits.
    const animate = !reduce.matches && viewport.scrollWidth > viewport.clientWidth + 1;
    section.classList.toggle("news--auto", animate);
    button.hidden = !animate;
    if (animate) {
      const addSet = () => {
        const set = originals.map((card) => {
          const copy = card.cloneNode(true);
          copy.setAttribute("aria-hidden", "true");
          copy.setAttribute("inert", "");
          return copy;
        });
        track.append(...set);
        copies.push(...set);
      };
      addSet();
      // Where the first card sits when the row is at rest (after the left margin).
      start = originals[0].offsetLeft;
      setWidth = copies[0].offsetLeft - start;
      // The row must stay full on the right until the jump back.
      const sets = Math.ceil(viewport.clientWidth / setWidth);
      for (let i = 1; i < sets; i++) addSet();
    }
    update();
  }

  button.addEventListener("click", () => {
    state.paused = !state.paused;
    update();
  });

  viewport.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "touch") return;
    state.hover = true;
    update();
  });
  viewport.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "touch") return;
    state.hover = false;
    update();
  });

  viewport.addEventListener("focusin", () => {
    state.focus = true;
    update();
  });
  viewport.addEventListener("focusout", (e) => {
    if (viewport.contains(e.relatedTarget)) return;
    state.focus = false;
    update();
  });

  const resumeLater = () => {
    clearTimeout(touchTimer);
    touchTimer = setTimeout(() => {
      state.touch = false;
      update();
    }, NEWS_TOUCH_RESUME_MS);
  };
  viewport.addEventListener("touchstart", () => {
    fingerDown = true;
    clearTimeout(touchTimer);
    state.touch = true;
    update();
  }, { passive: true });
  const fingerUp = () => {
    fingerDown = false;
    resumeLater();
  };
  viewport.addEventListener("touchend", fingerUp, { passive: true });
  viewport.addEventListener("touchcancel", fingerUp, { passive: true });
  // A swipe keeps gliding after the finger lifts. Wait until it settles.
  viewport.addEventListener("scroll", () => {
    if (state.touch && !fingerDown) resumeLater();
  }, { passive: true });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      state.onScreen = entries[entries.length - 1].isIntersecting;
      update();
    }).observe(viewport);
  }

  // Rebuild when the row changes width (phone turned, window resized).
  if ("ResizeObserver" in window) {
    new ResizeObserver(() => {
      const width = viewport.clientWidth;
      if (width === lastWidth) return;
      lastWidth = width;
      setMode();
    }).observe(viewport);
  }

  reduce.addEventListener("change", setMode);
  lastWidth = viewport.clientWidth;
  setMode();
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

  const [configResult, orgsResult, newsResult, resourcesResult] = await Promise.allSettled([
    fetchJson(CONFIG_URL),
    fetchJson(ORGS_URL),
    fetchJson(NEWS_URL),
    fetchJson(RESOURCES_URL),
  ]);

  if (resourcesResult.status === "fulfilled") {
    renderResources(resourcesResult.value);
  } else {
    console.error("Could not load data/resources.json.", resourcesResult.reason);
  }

  if (newsResult.status === "fulfilled") {
    renderNews(newsResult.value);
  } else {
    console.error("Could not load data/news.json.", newsResult.reason);
  }

  let config = null;
  if (configResult.status === "fulfilled") {
    config = configResult.value;
    applyConfig(config);
    applyHeroPhoto(config);
  } else {
    console.error("Could not load data/config.json.", configResult.reason);
  }

  const enrollment = readEnrollment(config);
  if (enrollment) {
    renderEnrollmentSummary(enrollment, config);
    renderEnrollmentTable(enrollment);
  }

  let orgs = [];
  if (orgsResult.status === "fulfilled") {
    orgs = Array.isArray(orgsResult.value.organizations) ? orgsResult.value.organizations : [];
  } else {
    console.error("Could not load data/orgs.json.", orgsResult.reason);
  }

  let sheet = null;
  try {
    if (!config || !config.csvUrl) throw new Error("No csvUrl in data/config.json.");
    sheet = readSheet(await fetchText(config.csvUrl));
  } catch (err) {
    console.error("Progress totals could not be loaded.", err);
  }

  let rows = sheet ? sheet.shown : null;
  if (rows && rows.length === 0) {
    console.error('No rows in the sheet have "Show on site" set to TRUE.');
    rows = null;
  }

  renderTotal(sheet, config, orgs.length, enrollment);
  renderOrgs(orgs, rows, enrollment);
  renderOrgList(orgs);
  fillBars();
}

main();
