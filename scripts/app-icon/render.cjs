// Renders the glass app icon masters (1024px) from icon.html + t.png.
// Needs playwright-core (any workspace copy) and its Chromium.
const path = require("path");
const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  await p.goto("file://" + path.join(__dirname, "icon.html"));
  await p.waitForTimeout(300);
  for (const id of ["ios", "watch", "rounded"])
    await p.locator("#" + id).screenshot({ path: path.join(__dirname, id + "-1024.png"), omitBackground: id === "rounded" });
  await b.close();
})();
