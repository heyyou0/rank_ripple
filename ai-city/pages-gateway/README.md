# RankRipple — Pages address gateway

Production branch: `pages-gateway`. Cloudflare Pages project name `rank-ripple`,
root directory `ai-city/pages-gateway`, framework None, build command `exit 0`,
output directory `public`. Wrangler's Pages config binds the existing production
Worker as `RANKRIPPLE_ORIGIN` in production only. Do not create another database or
replace the original Worker. Every request (including static assets and release.json)
is served by that Worker, so the existing GenRank release automation remains the
single source of truth. The gateway changes the legacy absolute address in rendered
HTML, sitemap and robots.txt; the pre-rendered social card image is unchanged.
The old Worker endpoint remains functional and browser-local sessions are origin-specific.
Preview hostnames cannot access production data. Verify the real Pages deployment,
public release hash, same-origin API/health and city reads before changing submission URLs.
