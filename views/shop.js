// views/shop.js — spend points on looks and effects. Lifetime points (and
// levels) never go down; the shop has its own balance: lifetime minus spent.

import { SHOP } from "../config.js";
import { setSetting } from "../db.js";
import { pointsBalance } from "../scoring.js";
import { h, fmtNum, queueCard } from "../ui.js";

export function render(root, ctx) {
  const { state, back, refresh } = ctx;
  const s = state.data.settings;
  const bought = s.shopBought || [];
  const balance = pointsBalance(state.result.totalPoints, bought, SHOP);

  async function buy(item) {
    if (balance < item.cost) return;
    if (!confirm(`Unlock ${item.name} for ${fmtNum(item.cost)} points?`)) return;
    await setSetting("shopBought", [...bought, item.id]);
    // Switch it on right away.
    if (item.kind === "theme") await setSetting("theme", item.id.replace("theme_", ""));
    else await setSetting("fx", { ...(s.fx || {}), [item.id]: true });
    queueCard({ emoji: item.emoji, title: `${item.name} unlocked`, text: item.kind === "theme" ? "It's on now. Switch any time in Settings → Appearance." : "It's on now. Switch it off here any time.", first: true });
    await refresh();
  }
  const useTheme = (item) => setSetting("theme", item.id.replace("theme_", "")).then(refresh);
  const toggleFx = (item) => setSetting("fx", { ...(s.fx || {}), [item.id]: !s.fx?.[item.id] }).then(refresh);

  const row = (item) => {
    const own = bought.includes(item.id);
    const inUse = item.kind === "theme" ? s.theme === item.id.replace("theme_", "") : !!s.fx?.[item.id];
    return h("li.store-row" + (own ? ".own" : ""),
      h("span.store-emoji", { "aria-hidden": "true" }, item.emoji),
      h("span.grow", h("b", item.name), h("span.small.muted.block", item.text)),
      own
        ? item.kind === "theme"
          ? h("button" + (inUse ? ".secondary" : ""), { disabled: inUse, onclick: () => useTheme(item) }, inUse ? "In use" : "Use")
          : h("button" + (inUse ? ".secondary" : ""), { onclick: () => toggleFx(item) }, inUse ? "On" : "Off")
        : h("button", { disabled: balance < item.cost, onclick: () => buy(item) }, `${fmtNum(item.cost)} pts`));
  };

  root.append(...[
    back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
    h("h1", "Points shop"),
    h("div.card.shop-balance",
      h("div.small.muted", "To spend"),
      h("b", `${fmtNum(balance)} pts`),
      h("div.small.muted", `Lifetime ${fmtNum(state.result.totalPoints)}. Spending never lowers your level.`)),
    h("h2", "Themes"),
    h("ul.store-list.card", SHOP.filter((i) => i.kind === "theme").map(row)),
    h("h2", "Effects"),
    h("ul.store-list.card", SHOP.filter((i) => i.kind === "fx").map(row)),
  ].filter(Boolean));
}
