require("dotenv").config();
const { Telegraf } = require("telegraf");

const bot = new Telegraf(process.env.BOT_TOKEN);

const AFFILIATE_ID = process.env.SHOPEE_AFFILIATE_ID;
const DEFAULT_SUB_ID = process.env.DEFAULT_SUB_ID || "telegram_bot";

function isShopeeLink(url) {
  return (
    url.includes("shopee.vn") ||
    url.includes("s.shopee.vn") ||
    url.includes("shope.ee") ||
    url.includes("shp.ee")
  );
}

function extractUrls(text) {
  const regex = /(https?:\/\/[^\s]+)/g;
  return text.match(regex) || [];
}

function needsResolve(url) {
  if (url.includes("an_redir")) return false;

  try {
    const { hostname, pathname } = new URL(url);
    if (hostname === "shopee.vn") {
      return (
        !pathname.startsWith("/product/") && !/-i\.\d+/.test(pathname)
      );
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeShopeeUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "shopee.vn" && parsed.pathname.startsWith("/product/")) {
      parsed.search = "";
      parsed.hash = "";
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

async function resolveShopeeLink(url) {
  if (!needsResolve(url)) return normalizeShopeeUrl(url);

  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Không mở được link Shopee (${response.status})`);
  }

  if (!response.url.includes("shopee.vn")) {
    throw new Error("Link không trỏ tới sản phẩm Shopee hợp lệ");
  }

  return normalizeShopeeUrl(response.url);
}

function createShopeeAffLink(originalLink, subId = DEFAULT_SUB_ID) {
  return `https://s.shopee.vn/an_redir?origin_link=${encodeURIComponent(
    originalLink
  )}&affiliate_id=${encodeURIComponent(
    AFFILIATE_ID
  )}&sub_id=${encodeURIComponent(subId)}`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

bot.start((ctx) => {
  ctx.reply(
    "Gửi cho tôi link sản phẩm Shopee, tôi sẽ chuyển thành link affiliate cho bạn."
  );
});

bot.on("text", async (ctx) => {
  const text = ctx.message.text;
  const urls = extractUrls(text);

  if (!urls.length) {
    return ctx.reply("Bạn hãy gửi một link sản phẩm Shopee.");
  }

  const shopeeLinks = urls.filter(isShopeeLink);

  if (!shopeeLinks.length) {
    return ctx.reply("Link này không phải link Shopee hợp lệ.");
  }

  try {
    const results = await Promise.all(
      shopeeLinks.map(async (link, index) => {
        const subId = `telegram_${ctx.from.id}_${Date.now()}_${index + 1}`;
        const resolvedLink = await resolveShopeeLink(link);
        const affLink = createShopeeAffLink(resolvedLink, subId);
        const displayLink = escapeHtml(affLink);

        return `🔗 Link mua hàng qua affiliate:\n\n<a href="${displayLink}">🛒 Bấm để mở link Shopee</a>\n\n💡 Click vào link trên để ủng hộ nhóm nhé! Giá không đổi 😊`;
      })
    );

      await ctx.reply(results.join("\n\n"), {
      parse_mode: "HTML",
      disable_web_page_preview: true,
    });
  } catch (error) {
    console.error("resolveShopeeLink failed:", error);
    await ctx.reply(
      "Không mở được link Shopee. Hãy thử gửi link đầy đủ dạng shopee.vn/product/..."
    );
  }
});

bot.launch();

console.log("Shopee Affiliate Telegram Bot is running...");
