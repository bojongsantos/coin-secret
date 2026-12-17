import test from "node:test";
import assert from "node:assert/strict";

import { LEGAL_DOCUMENTS, LEGAL_SLUGS, legalDocument, bilingualText, LEGAL_EFFECTIVE_DATE, LEGAL_OPERATOR } from "@/core/domain/legal/documents";

test("every legal slug resolves to a document with both languages", () => {
  assert.equal(LEGAL_SLUGS.length, 4, "footer links all four documents");
  for (const slug of LEGAL_SLUGS) {
    const document = legalDocument(slug);
    assert.equal(document.slug, slug);
    assert.ok(document.title.id && document.title.en, `${slug} title is bilingual`);
    assert.ok(document.summary.id && document.summary.en, `${slug} summary is bilingual`);
    assert.ok(document.sections.length > 0, `${slug} has content`);
  }
});

test("no document leaves an empty translation on either language", () => {
  for (const slug of LEGAL_SLUGS) {
    for (const section of LEGAL_DOCUMENTS[slug].sections) {
      assert.ok(section.heading.id && section.heading.en, `${slug}: ${section.heading.en} heading bilingual`);
      for (const paragraph of section.paragraphs) {
        assert.ok(paragraph.id.trim() && paragraph.en.trim(), `${slug}: empty paragraph translation`);
      }
      for (const item of section.items ?? []) {
        assert.ok(item.id.trim() && item.en.trim(), `${slug}: empty item translation`);
      }
    }
  }
});

test("bilingualText picks the requested language", () => {
  const value = { id: "Indonesia", en: "English" };
  assert.equal(bilingualText(value, "id"), "Indonesia");
  assert.equal(bilingualText(value, "en"), "English");
});

test("the refund policy states the user's chosen no-refund + full revoke rule", () => {
  const refund = LEGAL_DOCUMENTS.refund;
  const idText = refund.sections.map((s) => s.paragraphs.map((p) => p.id)).flat().join("\n");
  const enText = refund.sections.map((s) => s.paragraphs.map((p) => p.en)).flat().join("\n");
  assert.match(idText, /seluruh akses Pro pada akun Anda dicabut/);
  assert.match(enText, /all Pro access on your account is revoked/);
  assert.match(idText, /tidak menyediakan pengembalian dana/);
});

test("documents carry an effective date and operator details", () => {
  assert.match(LEGAL_EFFECTIVE_DATE, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(LEGAL_OPERATOR.name.length > 0);
  assert.ok(LEGAL_OPERATOR.supportEmail.includes("@"));
  assert.ok(LEGAL_OPERATOR.jurisdiction.id && LEGAL_OPERATOR.jurisdiction.en);
});

test("both versions of subscription terms quote Rupiah only", () => {
  const text = JSON.stringify(LEGAL_DOCUMENTS);
  assert.doesNotMatch(text, /dolar|dollar|\bUSD\b|\$\d/i);
  assert.match(text, /Rupiah \(IDR\)/);
  assert.match(text, /Indonesian rupiah \(IDR\)/);
});
