/* Acceptance audit for a Playwright page. Call after synthetic fixtures finish loading.
 * No browser dependency or credentials are needed to import this module.
 * Example: assert.deepEqual((await compactReport(page)).issues, []);
 * Layout evidence contains geometry, never names, form values or API responses.
 */
async function compactReport(page, { rows = true } = {}) {
  return page.evaluate(
    ({ rows }) => {
      const visible = (e) => {
        const r = e.getBoundingClientRect();
        return r.width > 2 && r.height > 2 && e.checkVisibility();
      };
      const rect = (e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom };
      };
      const issues = [];
      const headings = [
        ...document.querySelectorAll(
          "main h1, main h2, main h3, dialog [data-ui-title]",
        ),
      ]
        .filter(visible)
        .map((e) => {
          const size = parseFloat(getComputedStyle(e).fontSize);
          const expected =
            e.dataset.uiTitle === "dialog"
              ? 20
              : e.tagName === "H1"
                ? 26
                : e.tagName === "H2"
                  ? 15
                  : 14;
          if (size !== expected)
            issues.push({ type: "heading", size, expected });
          return { tag: e.tagName, size };
        });
      const stats = [...document.querySelectorAll('[data-ui="stat-card"]')]
        .filter(visible)
        .map((e) => {
          const r = rect(e);
          if (r.h > 84.5) issues.push({ type: "stat", height: r.h });
          return r;
        });
      const sidebar = document.querySelector(".sidebar");
      const topbar = document.querySelector('[data-ui="topbar"], .topbar');
      if (
        sidebar &&
        visible(sidebar) &&
        innerWidth >= 1280 &&
        Math.abs(rect(sidebar).w - 248) > 1
      )
        issues.push({ type: "sidebar", width: rect(sidebar).w });
      if (topbar && visible(topbar) && Math.abs(rect(topbar).h - 56) > 1)
        issues.push({ type: "topbar", height: rect(topbar).h });
      const tables = [
        ...document.querySelectorAll('main table[data-ui="table"]'),
      ]
        .filter(visible)
        .map((t) => {
          const rs = [...t.querySelectorAll(":scope > tbody > tr")].filter(
            visible,
          );
          const kind = t.dataset.uiKind,
            cards = t.dataset.uiLayout === "cards";
          const first8 = rs.slice(0, 8).map(rect),
            eighth = first8[7];
          const limit =
            kind === "matrix"
              ? 50.5
              : kind === "journal"
                ? 30.5
                : kind === "attendance"
                  ? 36.5
                  : 56.5;
          const bad = cards ? [] : first8.filter((r) => r.h > limit);
          if (bad.length)
            issues.push({
              type: "row-height",
              kind,
              heights: bad.map((r) => r.h),
            });
          if (
            rows &&
            innerWidth === 1366 &&
            innerHeight === 768 &&
            eighth &&
            eighth.bottom > 768.5
          )
            issues.push({ type: "eight-rows", kind, bottom: eighth.bottom });
          if (cards) {
            for (let i = 0; i < first8.length; i++)
              for (let j = i + 1; j < first8.length; j++) {
                const a = first8[i],
                  b = first8[j];
                if (
                  Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) + 1 &&
                  Math.min(a.bottom, b.bottom) > Math.max(a.y, b.y) + 1
                )
                  issues.push({ type: "overlapping-cards", rows: [i, j] });
              }
          }
          return {
            kind,
            cards,
            count: rs.length,
            first8,
            scroll:
              t.parentElement.scrollWidth > t.parentElement.clientWidth + 1,
          };
        });
      if (document.documentElement.scrollWidth > innerWidth + 1)
        issues.push({
          type: "page-overflow",
          width: document.documentElement.scrollWidth,
          viewport: innerWidth,
        });
      return {
        url: location.pathname,
        viewport: [innerWidth, innerHeight],
        headings,
        stats,
        tables,
        issues,
      };
    },
    { rows },
  );
}
module.exports = { compactReport };
