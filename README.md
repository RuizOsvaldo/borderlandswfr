# Borderlands WFR Training fundraising page

One public page for Borderlands Wilderness First Responder Training. It shows the combined total, each organization's progress, and links to each organization's own website and donation page. Partners embed the same page on their own sites, so every site shows the same numbers.

Live page: https://borderlandswfr.org/

## How the page gets its numbers

Every number on the page lives in this repository and is updated by hand:

- **Money:** each organization's goal, amount raised and donate link, and whether it shows a progress bar, are in `data/fundraising.csv`.
- **Enrollment:** how many volunteers are registered, by organization, is in `data/config.json`.

The committee's budget sheet stays private. When its numbers change, copy them into these two files.

## Update the totals

1. Open `data/fundraising.csv`.
2. Change **Raised** on the organization's row. Then change **Raised** on the row named **Total** to the sum of the column.
3. Commit the change. The live page shows it within a few minutes.

**The combined total at the top** works like this:

- The amount raised is the **Raised** value in the row named **Total**.
- The goal is `totalGoal` in `data/config.json` (currently 39,300). Change it there. Keep it equal to the sum of the **Goal** column and the **Total** row's Goal. The description at the top shows it too.
- The volunteer count is the sum of `enrollment` in `data/config.json`.
- The organization count is the number of organizations in `data/orgs.json`, which is the same list shown under "Coalition organizations".

If the file has no row named exactly `Total`, the total box shows "Progress totals are not available right now." The organization boxes keep working.

**Each organization's box** uses its own row:

- **Goal** and **Raised** for the progress bar. The goal is the total cost for the organization's volunteers, rounded up to the next $100.
- **Donate link** is where the "Donate to [Org]" button goes. It must start with `https://`. If it's blank or doesn't start with `https://`, the page shows "Donation link coming soon." instead of a button.
- **Fully funded:** when Raised is equal to or more than Goal, the box shows "Fully funded." in place of the donate button, even if there is a donate link. Also add that amount to the `Total` row's Raised, since the total box reads only that row.
- **Show on site** set to `TRUE` gives the organization a progress block. `FALSE` leaves it out.

Amounts can be plain numbers (`11800`) or written as money in quotes (`"$11,800"`). A `-` counts as zero.

## Update the enrollment numbers

All volunteer counts come from `enrollment` in `data/config.json`. Change `new` (first-time certifications) and `recert` (recertifications) for each organization, and the page updates everything else:

- The description at the top: how many have registered, and how many are recertifying and new. The same paragraph shows the total cost (`totalGoal`) and the deposit each volunteer pays (`deposit`) from the same file.
- The line under each organization's description ("20 members are attending this year's training."). `organization` must match the name in `data/orgs.json` exactly. Organizations not listed in `enrollment` show no line.
- The volunteer count in the total box.
- The "Registered volunteers by organization" table, including its totals.

Seat prices change when enrollment changes, because the instructor, venue and financial aid costs are split across everyone enrolled. So do these together:

1. In the budget sheet, update the enrollment counts. It works out the new seat prices and each organization's total cost.
2. In `data/config.json`, update `enrollment`, then copy the new recert and new-certification seat prices into `seatCost`.
3. In `data/fundraising.csv`, set each organization's **Goal** to its total cost rounded up to the next $100. Put the sum of those goals in the **Total** row's Goal and in `totalGoal` in `data/config.json`.

Only put counts in this file, never names or survey answers.

## Change the words on the page

| What | Where |
|---|---|
| Title, program description, section headings, questions and answers, footer line | `index.html` |
| An organization's description, website, link text, or fiscal sponsor | `data/orgs.json` |
| The cards under "Why this training matters" | `data/resources.json` |
| The articles under "In the news" | `data/news.json` |
| Total cost, seat costs, the deposit, enrollment numbers, contact email | `data/config.json` |

Writing rules for this page: short, plain sentences. No em dashes, emojis, or exclamation points. Don't name or picture volunteers or migrants.

You can edit these files right on GitHub: open the file, click the pencil icon, make the change, and click "Commit changes". The live page updates within a minute or two.

If you change `styles.css` or `app.js`, also change the `?v=` number where `index.html` loads them (for example `?v=2026-12-09b` to `?v=2026-12-10`). Browsers keep those two files for a few minutes, and a new number makes them load the new version right away. A hard refresh (Cmd+Shift+R on a Mac, Ctrl+F5 on Windows) also shows the newest version.

## Add or change the photo at the top

1. Save the photo in `assets/photos/` (about 1900px wide, under 400 KB, landscape).
2. In `data/config.json`, set `heroPhoto` to its path, for example `"heroPhoto": "assets/photos/hero.jpg"`.
3. To go back to a plain dark background, set it to `""`.

Only use photos you have permission to use. A dark layer goes over the photo so the white text stays readable. The photo stays still while the page scrolls over it. It scrolls normally for visitors who have asked their device for less motion, and inside partner iframes.

The photo at the top is `hero.jpg`, the bottom half of the original hiking photo. Its bottom edge always shows; on wide screens a little is cut from its top. The full photo is saved as `assets/photos/hero-full.jpg`; to use it instead, set `heroPhoto` to `"assets/photos/hero-full.jpg"`. To show a different part of a photo, crop the file itself: on phones the photo fills the screen top to bottom, so the whole height of the file always shows.

## Change the cards under "Why this training matters"

The three cards between the description and the total box live in `data/resources.json` and show in the order listed. Each one has:

- `title`: the card's heading.
- `credit`: the small line under the title, such as "From No More Deaths". Use `""` to show none.
- `description`: a few short, plain sentences.
- `linkText`: the words of the link at the bottom of the card, such as "Read the report (PDF)".
- `url`: the address the link opens in a new tab, starting with `https://`.
- `graphic`: the drawing at the top of the card, a file in `assets/graphics/`. Use `""` for no drawing.

A card without a title, description, link text or `https://` link is skipped, and the browser console says why. If the file has no cards, the section is hidden. On wide screens the cards sit in three columns of the same height; on phones they stack.

The drawings in `assets/graphics/` were drawn for this page. To add one, keep it in the same style: teal lines (`#29af8a`), `stroke-width="3"`, no fill or a very light one, and a `viewBox` 160 wide by 120 tall with the drawing centered in it, so it shows at the same size and lines up with the others. Don't use other sites' images or logos.

## Add or change an article under "In the news"

The news row sits near the bottom of the page, after the organizations and before Questions. Articles live in `data/news.json` and show in the order listed. Each one needs:

- `outlet`: the publication's name.
- `headline`: copied exactly as it appears at the top of the article page.
- `date`: the publish date printed on the article, written `YYYY-MM-DD`.
- `url`: the full article address, starting with `https://`.

Show the headline only. Don't copy any other text or images from the article.

The row moves slowly on its own and loops. It stops while someone hovers over it, tabs into it, or touches it, and visitors can press Pause. For visitors who have asked their device for less motion, it doesn't move; they scroll or swipe it themselves. If `data/news.json` has no articles, the section is hidden.

## Add an organization

**To list it by name only** (no logo or description), add an entry to `data/orgs.json` with `"listOnly": true`, its name, and its website (or `null` if there is no confirmed official site). It appears in the "Coalition organizations" list and counts toward the organization number in the total box.

**To give it a full block with a logo and description:**

1. Save its logo in `assets/logos/` (SVG if they have one, otherwise a PNG or JPG). Only use a logo and description the organization has approved.
2. Add an entry to `data/orgs.json`. Copy an existing entry and change each field. The comments at the top of that file explain each one.
3. In `data/fundraising.csv`, add a row with the **exact same name** in the Organization column. Set **Show on site** to `TRUE` if they are fundraising this cycle.

An organization in `orgs.json` that has no `TRUE` row in `data/fundraising.csv` appears under "Also part of the coalition", with no progress bar or donate button. List-only organizations never get a block of their own, unless `data/fundraising.csv` shows them with `TRUE`; then they get a progress block with just their name and website link.

## Remove an organization

1. Delete its entry from `data/orgs.json`.
2. Set **Show on site** to `FALSE` in `data/fundraising.csv`, or delete the row.
3. Delete its logo from `assets/logos/` if nothing else uses it.

To move an organization from the grid to "Also part of the coalition", just set **Show on site** to `FALSE`.

## Embed the page on a partner site

1. Open `embed.html` and copy everything from `<div class="borderlandswfr-embed">` to the last `</div>`.
2. Paste it into your site builder's custom code block:
   - **WordPress:** a "Custom HTML" block.
   - **Squarespace:** a "Code" block.
   - **Wix:** "Embed Code" > "Embed HTML". Wix runs custom code inside its own frame, so the automatic height may not work. If the page looks cut off, change `height:1800px` in the code to a larger number.
3. Publish and check that the whole page shows with no scroll bar inside it.

The page tells the iframe how tall it is, and the iframe resizes to fit. All links open in a new tab, so visitors stay on your site. Don't add a `sandbox` attribute to the iframe, because that blocks new tabs.

## Use a published Google Sheet instead (optional)

`csvUrl` in `data/config.json` can also point to a Google Sheet tab published to the web as CSV (File > Share > Publish to web), with the columns Organization, Goal, Raised, Donate link and Show on site. Anyone with that link can read the tab.

## Preview on your computer

Browsers won't load the data files when you open `index.html` directly, so run a small local server:

```
cd borderlandswfr
python3 -m http.server 8000
```

Then open http://localhost:8000.

## If something looks wrong

- **"Progress totals are not available right now."** The page couldn't read `data/fundraising.csv`, or the file has no row named `Total`. Check the file, and that `csvUrl` in `data/config.json` is `data/fundraising.csv`.
- **An organization is missing from the grid.** Check that its name in `data/fundraising.csv` matches `data/orgs.json` exactly, and that **Show on site** is `TRUE`.
- Open the browser's developer console on the page. It logs a plain-language note for each problem it finds, such as a missing donate link or a name that doesn't match.

## Files

```
index.html        the page
styles.css        layout and colors
app.js            reads the data and draws the page
data/orgs.json    organizations: names, links, logos, descriptions, sources
data/resources.json  cards under "Why this training matters": title, credit, description, link, drawing
data/news.json    articles under "In the news": outlet, headline, date, link
data/config.json  goal, seat costs, enrollment numbers, contact email
data/fundraising.csv  each organization's goal, amount raised, donate link
assets/logos/     organization logos
assets/graphics/  drawings for the "Why this training matters" cards
assets/photos/    photos (set the one at the top in data/config.json; hero-full.jpg is the uncropped original, not loaded)
assets/icons/     the browser tab icon: a white first-aid cross on the page's green (favicon.svg, plus PNG copies for older browsers and iPhone home screens)
assets/fonts/     Montserrat and Lato, served from this site (SIL Open Font License)
embed.html        code partners paste into their sites
```

The page scales with the screen. Sizes in `styles.css` are in `rem`, and the base size set on `html` grows on screens wider than about 1280px, using the window's width and height, so a large monitor shows the same layout bigger instead of a small column in the middle. Phones, tablets and laptops get the browser's normal text size.

The look follows borderangels.org: Montserrat headings, Lato text and teal buttons. Border Angels' bright teal (#29af8a) is too light behind white text, so buttons and links use a darker teal (#1a7a60) and the bright one is used only on dark backgrounds.

## Moving the page later

The page is plain HTML, CSS and JavaScript with no build step, so it can be hosted anywhere that serves static files. After moving it, change the `src` link in `embed.html` and send partners the new embed code.
