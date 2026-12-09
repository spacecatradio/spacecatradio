# Space Cat Radio website

A hand-coded static site: no build step, no server, no database. Hosted free on GitHub Pages.

## Files

- `index.html`, `episodes.html`, `about.html`, `contact.html`, `subscribe.html`: the pages
- `js/config.js`: **name, logo, email, links and counter settings live here**
- `episodes.json`: the list of episodes (managed through the admin page)
- `admin/index.html`: the episode admin page (live at spacecatradio.com/admin/)
- `css/style.css`: the look (colours and fonts are set at the top)
- `fonts/`: the self-hosted fonts (Playfair Display and Caveat Brush, both SIL Open Font License). Keep the licence files.
- `CNAME`: tells GitHub Pages your domain (keep this file)

## Go live (one-off, about 20 minutes)

1. On GitHub (logged in as spacecatradio), create a **public** repository, e.g. `site`.
2. Click **Add file > Upload files**, drag in everything from this folder (including the `css`, `js`, `admin`, `fonts` and `img` folders), and **Commit changes**.
3. In the repo go to **Settings > Pages**. Under **Build and deployment**, set Source to **Deploy from a branch**, branch **main**, folder **/ (root)**, then Save.
4. Still in **Settings > Pages**, enter `spacecatradio.com` under **Custom domain** and Save. **Do this before changing DNS.**
5. At your domain registrar, add these DNS records (remove any default parking records first):
   - Four **A** records for host `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - One **CNAME** record for host `www`, value `spacecatradio.github.io` (use your GitHub username)
6. Wait for DNS to settle (up to 24 hours, often minutes), then tick **Enforce HTTPS** in Settings > Pages.

## Add an episode (about 5 minutes)

1. Upload the episode to Mixcloud and copy its link.
2. Open `spacecatradio.com/admin/`.
3. Fill in the title, paste the Mixcloud link (a player preview appears), paste the tracklist, click **Add episode**.
4. Click **Download episodes.json**.
5. In your GitHub repo: **Add file > Upload files**, drag the file in (it replaces the old one), **Commit changes**.
6. The site updates in about a minute.

The admin page can't change anything by itself, so it is safe for it to be public. It only prepares the file you upload.

## Swapping the name, logo or domain

- Name, tagline, email: edit `js/config.js`.
- Logo: add an image to `img/`, set `logoImage` in `js/config.js`.
- Cat artwork: same, with `mascotImage` (About page) and `mascotImageHome` (home page).
- Domain: change `CNAME` and the Custom domain setting in GitHub Pages.

## Changing the look

- Colours: the `:root` block at the top of `css/style.css`.
- Handwriting font: add an `@font-face` for your own font in `css/style.css`, then put its name first in `--hand`.

## Favicon, share preview and 404 page

- `favicon.ico` and `apple-touch-icon.png`: the small icon in browser tabs and on phone home screens.
- `img/share.jpg`: the image shown when a link to the site is shared (1200 x 630).
- `404.html`: the "page not found" page.
- The name, description and share image are also written into the `<head>` of each page (the `og:` tags), because link previews can't run the site's JavaScript. If you change the name or domain, search the HTML files for "Space Cat Radio" and "spacecatradio.com" and update those too.

## Optional extras (all free, all set in `js/config.js`)

- **Visitor counter**: create a free GoatCounter account, put your code in `goatcounter`, and in its settings tick "Allow adding visitor counts on your website". Until then the counter shows dashes.
- **Contact form straight to your inbox**: make a free Formspree form pointing at hello@spacecatradio.com and paste its URL into `contactFormUrl`. Until then the form opens the visitor's email app.
- **Email list**: use a free list service (e.g. Buttondown), paste its form URL into `mailingListUrl`. Until then the form emails you a sign-up request.
- **Mixcloud follow button**: set `mixcloudUser`.
