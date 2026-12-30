import assert from "node:assert/strict";
import test from "node:test";

import { translations } from "@smart-cloud/aws-amplify-ui-react";

import {
  guardianReturnMessages,
  guardianReturnTranslations,
  signInMessages,
  signInStatusTranslations,
} from "../../main/src/shared/gatey-translations.ts";
import { createScopedAuthenticatorTranslations } from "../../main/src/shared/scoped-translations.ts";

test("localizes sign-in statuses and respects site wording", () => {
  for (const locale of ["de", "es", "fr", "hu"]) {
    const catalog = createScopedAuthenticatorTranslations(locale, {})[locale];
    for (const message of Object.values(signInMessages)) {
      assert.ok(catalog[message] && catalog[message] !== message);
    }
  }
  const custom = { fr: { [signInMessages.signingIn]: "Connexion au site…" } };
  assert.equal(
    createScopedAuthenticatorTranslations("fr", {}, custom).fr[signInMessages.signingIn],
    custom.fr[signInMessages.signingIn],
  );
});

test("uses active, site-default and English custom/base catalogs in order", () => {
  const scoped = createScopedAuthenticatorTranslations(
    "hu-HU",
    {
      en: {
        activeCustom: "English base",
        activeBase: "English base",
        defaultCustom: "English base",
        englishCustom: "English base",
        englishBase: "English base",
      },
      hu: {
        activeCustom: "Hungarian base",
        activeBase: "Hungarian base",
      },
      de: {
        activeCustom: "German base",
        activeBase: "German base",
        defaultCustom: "German base",
        defaultBase: "German base",
      },
    },
    {
      "en-US": {
        activeCustom: "English custom",
        activeBase: "English custom",
        defaultCustom: "English custom",
        englishCustom: "English custom",
      },
      "de-DE": {
        activeCustom: "German custom",
        activeBase: "German custom",
        defaultCustom: "German custom",
      },
      "hu-HU": {
        activeCustom: "Hungarian custom",
      },
    },
    "de-DE",
  );

  assert.deepEqual(scoped["hu-HU"], {
    ...guardianReturnTranslations.hu,
    ...signInStatusTranslations.hu,
    activeCustom: "Hungarian custom",
    activeBase: "Hungarian base",
    defaultCustom: "German custom",
    defaultBase: "German base",
    englishCustom: "English custom",
    englishBase: "English base",
  });
});

test("does not make a non-English site default part of active English", () => {
  const scoped = createScopedAuthenticatorTranslations(
    "en-US",
    {
      en: { title: "English base", baseOnly: "English base only" },
    },
    {
      "en-US": { title: "English custom" },
      "fr-FR": {
        title: "Titre français",
        frenchOnly: "Valeur française",
      },
    },
    "fr-FR",
  );

  assert.deepEqual(scoped["en-US"], {
    title: "English custom",
    baseOnly: "English base only",
  });
  assert.equal(scoped["en-US"].frenchOnly, undefined);
});

test("normalizes regional locale keys and does not mutate source catalogs", () => {
  const base = {
    en: { save: "Save" },
    hu: { save: "Mentés", cancel: "Mégse" },
  };
  const custom = {
    en_US: { customOnly: "English custom" },
    hu_HU: { save: "Változtatások mentése" },
  };
  const baseSnapshot = structuredClone(base);
  const customSnapshot = structuredClone(custom);

  const scoped = createScopedAuthenticatorTranslations(
    "hu_HU",
    base,
    custom,
    "en_US",
  );

  assert.deepEqual(scoped["hu-HU"], {
    ...guardianReturnTranslations.hu,
    ...signInStatusTranslations.hu,
    save: "Változtatások mentése",
    customOnly: "English custom",
    cancel: "Mégse",
  });
  assert.deepEqual(base, baseSnapshot);
  assert.deepEqual(custom, customSnapshot);
});

test("uses formal customer address in Gatey's supported customer locales", () => {
  const informalAddressPatterns: Record<string, RegExp> = {
    de: /(?<!\p{L})(?:du|dich|dir|dein(?:e|en|em|er|es)?|füge|fülle|gib|stelle|versuche|fahre|prüfe|überprüfe|speichere|melde|erstelle|starte|warte|kontaktiere|kannst|bist|hast|möchtest|willst|musst)(?!\p{L})/iu,
    es: /(?<!\p{L})(?:tú|tu|tus|te|ti|agrega|autentícate|comunícate|copia|ingresa|inténtalo|administra|inicia|perderás|puedes|tienes|perdiste|solicita|usas|inicies)(?!\p{L})/iu,
    fr: /(?<!\p{L})(?:tu|toi|ton|ta|tes|tiens|vérifie|essaie|continue|saisis|connecte|crée|peux)(?!\p{L})/iu,
    hu: /(?<!\p{L})(?:add meg|adj meg|töltsd|ellenőrizd|próbáld|folytasd|nézd át|mentsd|jelentkezz|regisztrálj|várj|indíts|jogosultságod|folytathatod|fiókoddal|hozzászólásod|ember vagy|elvesztetted|kódod)(?!\p{L})/iu,
  };

  for (const [locale, pattern] of Object.entries(informalAddressPatterns)) {
    const effective = createScopedAuthenticatorTranslations(
      locale,
      translations,
    )[locale];

    for (const [key, value] of Object.entries(effective)) {
      assert.equal(
        pattern.test(value),
        false,
        `${locale} uses informal address for ${key}: ${value}`,
      );
    }
  }
});

test("keeps site-authored translations above Gatey's built-in corrections", () => {
  const scoped = createScopedAuthenticatorTranslations(
    "es",
    translations,
    {
      es: {
        "Lost your code?": "Texto personalizado del sitio",
      },
    },
  );

  assert.equal(
    scoped.es["Lost your code?"],
    "Texto personalizado del sitio",
  );
});

test("localizes each protected-return status in the four translated WP Suite locales", () => {
  for (const locale of ["de-DE", "es-ES", "fr-FR", "hu-HU"]) {
    const effective = createScopedAuthenticatorTranslations(locale, translations)[locale];
    for (const key of Object.values(guardianReturnMessages)) {
      assert.ok(effective[key] && effective[key] !== key, `${locale} is missing ${key}`);
    }
  }
  const key = guardianReturnMessages.checking;
  const scoped = createScopedAuthenticatorTranslations("hu-HU", translations, { hu: { [key]: "Egyéni ellenőrzési üzenet…" } });
  assert.equal(scoped["hu-HU"][key], "Egyéni ellenőrzési üzenet…");
});
