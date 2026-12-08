import asyncio, pathlib, sys
from playwright.async_api import async_playwright
src = pathlib.Path(sys.argv[1]).resolve(); out = pathlib.Path(sys.argv[2]).resolve()
FOOT = ('<div style="font-family:system-ui,sans-serif;font-size:7.5pt;color:#6b7480;width:100%;padding:0 15mm;display:flex;justify-content:space-between;">'
        '<span>Chain Reaction — Facilitator guide</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>')
async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        pg = await br.new_page()
        await pg.goto(src.as_uri()); await pg.wait_for_load_state('networkidle')
        await pg.pdf(path=str(out), format='A4', print_background=True, display_header_footer=True,
                     header_template='<span></span>', footer_template=FOOT,
                     margin={'top':'15mm','bottom':'17mm','left':'15mm','right':'15mm'}, prefer_css_page_size=False, scale=0.85)
        await br.close()
asyncio.run(main())
