// ============================================================
// discover-2026-2027-codes.ts
// Descubre CodCompeticion y CodGrupo para la temporada 2026/2027 (CodTemporada=22)
// en www.rfcylf.es y marcadores.rfef.es
// ============================================================

import { chromium } from "playwright";

async function inspectSelectOptions(page: any, label: string) {
  return page.evaluate((lbl: string) => {
    const selects = Array.from(document.querySelectorAll("select"));
    return selects.map((s) => ({
      name: s.name,
      id: s.id,
      value: s.value,
      options: Array.from(s.options).map((o) => ({ value: o.value, text: o.text.trim() })),
    }));
  }, label);
}

async function discoverRfcylf() {
  console.log("\n=== RFCYLF (Castilla y León) 2026/2027 (CodTemporada=22) ===");
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    locale: "es-ES",
    extraHTTPHeaders: {
      "Accept-Language": "es-ES,es;q=0.9",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  await ctx.addCookies([
    { name: "cookie_aceptada", value: "1", domain: "www.rfcylf.es", path: "/", secure: true },
  ]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);

  await page.goto("https://www.rfcylf.es/", { waitUntil: "domcontentloaded" }).catch(() => null);
  await page.waitForTimeout(1500);

  await page.goto(
    "https://www.rfcylf.es/pnfg/NPcd/NFG_CmpJornada?cod_primaria=1000120&CodTemporada=22&CodCompeticion=24218932&CodGrupo=24218933&CodJornada=1",
    { waitUntil: "domcontentloaded" }
  );
  await page.waitForTimeout(2000);

  const selects = await inspectSelectOptions(page, "RFCYLF");
  const compSelect = selects.find(
    (s: any) =>
      s.name.toLowerCase().includes("competicion") ||
      s.id.toLowerCase().includes("competicion")
  );
  if (compSelect) {
    const targets = compSelect.options.filter((o: any) =>
      /tercera|regional|juvenil|nacional/i.test(o.text)
    );
    console.log("Competiciones relevantes:", JSON.stringify(targets, null, 2));

    for (const t of targets) {
      if (!t.value || t.value === "0") continue;
      if (
        !/tercera federaci|primera.*regional.*aficionados|liga nacional juvenil|regional.*juvenil|juvenil regional|1.*regional/i.test(
          t.text
        )
      ) {
        continue;
      }
      await page.goto(
        `https://www.rfcylf.es/pnfg/NPcd/NFG_CmpJornada?cod_primaria=1000120&CodTemporada=22&CodCompeticion=${t.value}`,
        { waitUntil: "domcontentloaded" }
      ).catch(() => null);
      await page.waitForTimeout(1200);
      const gs = await inspectSelectOptions(page, t.text);
      const grpSelect = gs.find(
        (s: any) =>
          s.name.toLowerCase().includes("grupo") || s.id.toLowerCase().includes("grupo")
      );
      console.log(
        `  -> [${t.value}] ${t.text}: GRUPOS =`,
        JSON.stringify(grpSelect?.options || [])
      );
    }
  } else {
    console.log("No se encontró select de competición. Selects:", JSON.stringify(selects.map((s: any) => ({ name: s.name, id: s.id, count: s.options.length }))));
  }

  await browser.close();
}

async function discoverRfef(codAgrupacion: string, label: string) {
  console.log(`\n=== RFEF ${label} (cod_agrupacion=${codAgrupacion}, CodTemporada=22) ===`);
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    locale: "es-ES",
    extraHTTPHeaders: {
      "Accept-Language": "es-ES,es;q=0.9",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  await ctx.addCookies([
    { name: "cookie_aceptada", value: "1", domain: "marcadores.rfef.es", path: "/", secure: true },
  ]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);

  await page.goto("https://marcadores.rfef.es/", { waitUntil: "domcontentloaded" }).catch(() => null);
  await page.waitForTimeout(1500);

  await page.goto(
    `https://marcadores.rfef.es/pnfg/NPcd/NFG_CmpJornada?cod_primaria=1000120&CodTemporada=22&cod_agrupacion=${codAgrupacion}`,
    { waitUntil: "domcontentloaded" }
  );
  await page.waitForTimeout(2000);

  const selects = await inspectSelectOptions(page, label);
  const compSelect = selects.find(
    (s: any) =>
      s.name.toLowerCase().includes("competicion") ||
      s.id.toLowerCase().includes("competicion")
  );

  if (compSelect) {
    const targets = compSelect.options.filter((o: any) =>
      /primera federaci|segunda federaci|divisi.n de honor/i.test(o.text)
    );
    console.log("Competiciones RFEF relevantes:", JSON.stringify(targets, null, 2));

    for (const t of targets) {
      if (!t.value || t.value === "0") continue;
      await page.goto(
        `https://marcadores.rfef.es/pnfg/NPcd/NFG_CmpJornada?cod_primaria=1000120&CodTemporada=22&cod_agrupacion=${codAgrupacion}&CodCompeticion=${t.value}`,
        { waitUntil: "domcontentloaded" }
      ).catch(() => null);
      await page.waitForTimeout(1200);
      const gs = await inspectSelectOptions(page, t.text);
      const grpSelect = gs.find(
        (s: any) =>
          s.name.toLowerCase().includes("grupo") || s.id.toLowerCase().includes("grupo")
      );
      console.log(
        `  -> [${t.value}] ${t.text}: GRUPOS =`,
        JSON.stringify(grpSelect?.options || [])
      );
    }
  } else {
    console.log("Selects en RFEF:", JSON.stringify(selects.map((s: any) => ({ name: s.name, id: s.id, count: s.options.length }))));
  }

  await browser.close();
}

async function main() {
  await discoverRfcylf();
  await discoverRfef("900160074", "1ª y 2ª Federación");
  await discoverRfef("900160070", "División de Honor Juvenil");
  process.exit(0);
}

main().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
