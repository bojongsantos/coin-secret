/**
 * The legal pages, as data.
 *
 * These documents state terms that bind the operator and the buyer, so they
 * live in the domain next to the pricing rules rather than inside a component
 * where a copy edit could quietly change a commitment. Both languages are
 * carried on every paragraph: the audience reads Indonesian and English, and a
 * single missing translation of a refund rule is exactly the kind of gap that
 * should be impossible to ship.
 */
import type { Locale } from "@/core/domain/i18n/locale";

export type LegalSlug = "terms" | "privacy" | "refund" | "support";

export interface Bilingual {
  id: string;
  en: string;
}

export interface LegalSection {
  heading: Bilingual;
  paragraphs: Bilingual[];
  /** Optional bullet list rendered under the paragraphs. */
  items?: Bilingual[];
}

export interface LegalDocument {
  slug: LegalSlug;
  title: Bilingual;
  summary: Bilingual;
  sections: LegalSection[];
}

/** Displayed on every document, so a reader can date the version they agreed to. */
export const LEGAL_EFFECTIVE_DATE = "2026-09-30";

export const LEGAL_OPERATOR = {
  name: "CoinSecret",
  jurisdiction: { id: "Indonesia", en: "Indonesia" } as Bilingual,
  supportEmail: "admin.coinsecret@gmail.com",
  site: "https://coinsecret.io",
};

const CONTACT: LegalSection = {
  heading: { id: "Kontak", en: "Contact" },
  paragraphs: [
    {
      id: `Pertanyaan tentang dokumen ini dapat dikirim ke ${LEGAL_OPERATOR.supportEmail}.`,
      en: `Questions about this document can be sent to ${LEGAL_OPERATOR.supportEmail}.`,
    },
  ],
};

const PERIOD_DAYS: LegalSection = {
  heading: { id: "Masa akses", en: "Access period" },
  paragraphs: [
    {
      id: "Setiap pembayaran yang berhasil menambah masa akses Pro sebesar durasi paket yang dibeli: 30 hari, 180 hari, atau 365 hari. Jika Anda masih memiliki masa aktif yang berjalan saat membeli paket baru, masa akses tersebut diperpanjang dari tanggal akhir yang sudah ada.",
      en: "Each successfully settled payment adds Pro access equal to the purchased package: 30 days, 180 days, or 365 days. If you still have an active period running when buying a new package, that access time extends from the existing end date.",
    },
    {
      id: "Harga dan durasi ditampilkan sebelum pembayaran. Pembayaran tidak berulang otomatis; tidak ada penagihan berkala tanpa pembelian baru.",
      en: "Price and duration are shown before payment. Payments do not renew automatically; there is no recurring charge without a new purchase.",
    },
  ],
};

export const LEGAL_DOCUMENTS: Record<LegalSlug, LegalDocument> = {
  terms: {
    slug: "terms",
    title: { id: "Syarat & Ketentuan", en: "Terms & Conditions" },
    summary: {
      id: "Ketentuan penggunaan CoinSecret, termasuk pembayaran dan batas tanggung jawab.",
      en: "The terms for using CoinSecret, including payment and limits of liability.",
    },
    sections: [
      {
        heading: { id: "Layanan", en: "The service" },
        paragraphs: [
          {
            id: `CoinSecret dioperasikan oleh ${LEGAL_OPERATOR.name} dan tunduk pada hukum ${LEGAL_OPERATOR.jurisdiction.id}. Layanan ini menyediakan analisis chart kripto berbasis aturan, pemindaian pasar, dan alat pendukung keputusan.`,
            en: `CoinSecret is operated by ${LEGAL_OPERATOR.name} and governed by the laws of ${LEGAL_OPERATOR.jurisdiction.en}. The service provides rule-based crypto chart analysis, market scanning, and decision-support tools.`,
          },
          {
            id: "Analisis yang ditampilkan dihasilkan oleh aturan teknis, bukan oleh model machine learning, dan bukan merupakan nasihat keuangan, rekomendasi investasi, atau ajakan bertransaksi.",
            en: "The analysis shown is produced by technical rules, not by a machine-learning model, and is not financial advice, an investment recommendation, or a solicitation to trade.",
          },
        ],
      },
      {
        heading: { id: "Tanggung jawab pengguna", en: "Your responsibility" },
        paragraphs: [
          {
            id: "Keputusan transaksi sepenuhnya milik Anda. Anda bertanggung jawab atas keamanan kredensial akun dan atas kepatuhan pada hukum yang berlaku di wilayah Anda.",
            en: "Trading decisions are entirely yours. You are responsible for keeping your account credentials secure and for complying with the laws that apply where you are.",
          },
        ],
        items: [
          { id: "Jangan gunakan layanan untuk penipuan atau kegiatan melawan hukum.", en: "Do not use the service for fraud or unlawful activity." },
        ],
      },
      {
        heading: { id: "Pembayaran", en: "Payment" },
        paragraphs: [
          {
            id: "Pembayaran diproses oleh penyedia pembayaran pihak ketiga. Akses Pro aktif setelah pembayaran dinyatakan berhasil oleh penyedia tersebut.",
            en: "Payments are processed by third-party payment providers. Pro access activates once the provider reports the payment as settled.",
          },
        ],
      },
      {
        heading: { id: "Harga", en: "Pricing" },
        paragraphs: [
          {
            id: `Harga dan durasi setiap paket ditampilkan di halaman Pricing, dalam Rupiah (IDR). Harga dapat berubah untuk pembelian berikutnya. Harga yang berlaku bagi Anda adalah harga yang tampil saat pembayaran diselesaikan.`,
            en: `The price and duration of each package are shown on the Pricing page, in Indonesian rupiah (IDR). Prices may change for future purchases. The price that applies to you is the one shown when payment is completed.`,
          },
        ],
      },
      {
        heading: { id: "Penghentian akses", en: "Ending access" },
        paragraphs: [
          {
            id: "Akses Pro berakhir saat masa akses paket yang dibeli habis. Refund atau chargeback atas satu order mencabut seluruh akses Pro, sebagaimana dijelaskan di Kebijakan Refund.",
            en: "Pro access ends when the purchased access period runs out. A refund or chargeback for one order revokes all Pro access, as explained in the Refund Policy.",
          },
        ],
      },
      {
        heading: { id: "Perubahan ketentuan", en: "Changes to these terms" },
        paragraphs: [
          {
            id: "Ketentuan dapat diperbarui. Versi terbaru selalu tersedia di halaman ini dengan tanggal berlaku yang diperbarui.",
            en: "These terms may be updated. The current version always appears on this page with an updated effective date.",
          },
        ],
      },
      {
        heading: { id: "Batasan tanggung jawab", en: "Limits of liability" },
        paragraphs: [
          {
            id: "Layanan disediakan apa adanya. Sejauh diizinkan hukum yang berlaku, CoinSecret tidak bertanggung jawab atas kerugian transaksi, kehilangan keuntungan, atau kerugian tidak langsung yang timbul dari penggunaan layanan.",
            en: "The service is provided as is. To the extent the applicable law allows, CoinSecret is not liable for trading losses, lost profits, or indirect losses arising from use of the service.",
          },
        ],
      },
      PERIOD_DAYS,
      CONTACT,
    ],
  },

  privacy: {
    slug: "privacy",
    title: { id: "Kebijakan Privasi", en: "Privacy Policy" },
    summary: {
      id: "Data apa yang kami proses, untuk apa, dan siapa yang menerimanya.",
      en: "What data we process, why, and who receives it.",
    },
    sections: [
      {
        heading: { id: "Data yang kami proses", en: "Data we process" },
        paragraphs: [
          {
            id: "Kami memproses data yang diperlukan untuk menjalankan akun dan pembayaran Anda.",
            en: "We process the data needed to run your account and your payments.",
          },
        ],
        items: [
          { id: "Nama dan alamat email akun.", en: "Account name and email address." },
          { id: "Kata sandi disimpan sebagai hash di database layanan ini, diproses oleh sistem autentikasi; kata sandi asli tidak pernah disimpan.", en: "Your password is stored as a hash in this service's own database, processed by our authentication system; the original password is never stored." },
          { id: "Alamat IP dan informasi perangkat pada sesi login.", en: "IP address and device information on login sessions." },
          { id: "Catatan pembayaran: nominal, mata uang, status, dan pengenal transaksi dari penyedia pembayaran.", en: "Payment records: amount, currency, status, and the transaction identifier from the payment provider." },
        ],
      },
      {
        heading: { id: "Kami tidak menyimpan data kartu", en: "We do not store card data" },
        paragraphs: [
          {
            id: "Kami tidak menerima atau menyimpan nomor kartu atau kredensial perbankan Anda; itu ditangani oleh penyedia pembayaran. Kami juga tidak pernah meminta kata sandi akun lain, PIN, private key, atau seed phrase dompet kripto Anda.",
            en: "We do not receive or store your card number or banking credentials; the payment provider handles those. We also never ask for a password to any other account, a PIN, a private key, or a crypto wallet seed phrase.",
          },
        ],
      },
      {
        heading: { id: "Tujuan pemrosesan", en: "Why we process it" },
        paragraphs: [
          {
            id: "Data dipakai untuk mengautentikasi Anda, mengaktifkan akses Pro yang Anda bayar, mengirim email akun seperti verifikasi dan reset sandi, mencegah penyalahgunaan, dan memenuhi kewajiban pembukuan.",
            en: "Data is used to authenticate you, activate the Pro access you paid for, send account email such as verification and password resets, prevent abuse, and meet bookkeeping obligations.",
          },
        ],
      },
      {
        heading: { id: "Pihak ketiga", en: "Third parties" },
        paragraphs: [
          {
            id: "Kami memakai penyedia pihak ketiga untuk memproses pembayaran, mengirim email transaksional, dan mengambil data pasar publik. Data pribadi hanya dibagikan sejauh yang diperlukan penyedia tersebut untuk menjalankan fungsinya.",
            en: "We use third-party providers to process payments, send transactional email, and fetch public market data. Personal data is shared only as far as those providers need it to perform their function.",
          },
        ],
      },
      {
        heading: { id: "Penyimpanan dan permintaan penghapusan", en: "Storage and deletion requests" },
        paragraphs: [
          {
            id: `Data akun dan pembayaran disimpan untuk menjalankan layanan dan memenuhi kewajiban hukum yang berlaku. Untuk menanyakan data Anda atau mengajukan permintaan penghapusan, hubungi ${LEGAL_OPERATOR.supportEmail}. Sebagian catatan pembayaran mungkin tetap perlu disimpan sesuai kewajiban hukum.`,
            en: `Account and payment data is stored to operate the service and meet applicable legal obligations. To ask about your data or request deletion, contact ${LEGAL_OPERATOR.supportEmail}. Some payment records may still need to be retained under applicable law.`,
          },
        ],
      },
      {
        heading: { id: "Penyimpanan lokal di browser", en: "Local browser storage" },
        paragraphs: [
          {
            id: "Browser Anda menyimpan preferensi tampilan seperti tema terang atau gelap dan pilihan bahasa. Data ini tidak dikirim ke server kami.",
            en: "Your browser stores display preferences such as light or dark theme and your language choice. This data is not sent to our servers.",
          },
        ],
      },
      {
        heading: { id: "Hak Anda", en: "Your rights" },
        paragraphs: [
          {
            id: "Anda dapat meminta salinan, koreksi, atau penghapusan data pribadi Anda sesuai hukum Indonesia yang berlaku.",
            en: "You may request a copy, correction, or deletion of your personal data in line with applicable Indonesian law.",
          },
        ],
      },
      CONTACT,
    ],
  },

  refund: {
    slug: "refund",
    title: { id: "Kebijakan Refund", en: "Refund Policy" },
    summary: {
      id: "Kebijakan pengembalian dana untuk pembelian paket Pro.",
      en: "Our refund policy for Pro package purchases.",
    },
    sections: [
      {
        heading: { id: "Tidak ada pengembalian dana", en: "No refunds" },
        paragraphs: [
          {
            id: "Pembayaran paket Pro bersifat final. Kecuali diwajibkan oleh hukum yang berlaku yang tidak dapat dikesampingkan oleh kesepakatan, CoinSecret tidak menyediakan pengembalian dana untuk pembelian yang sudah berhasil.",
            en: "Pro package payments are final. Except where non-waivable applicable law requires otherwise, CoinSecret does not provide refunds for completed purchases.",
          },
          {
            id: "Pastikan Anda sudah mencoba versi gratis terlebih dahulu sebelum membeli.",
            en: "Please try the free tier first before buying.",
          },
        ],
      },
      {
        heading: { id: "Refund dan sengketa dari penyedia pembayaran", en: "Provider refunds and chargebacks" },
        paragraphs: [
          {
            id: "Jika penyedia pembayaran atau bank Anda memproses refund atau sengketa (chargeback) atas salah satu order, seluruh akses Pro pada akun Anda dicabut. Ketentuan ini tidak mengurangi hak konsumen yang tidak dapat dikesampingkan menurut hukum yang berlaku.",
            en: "If your payment provider or bank processes a refund or chargeback for any order, all Pro access on your account is revoked. This policy does not limit consumer rights that cannot be waived under applicable law.",
          },
        ],
      },
      {
        heading: { id: "Kendala akses", en: "Access issues" },
        paragraphs: [
          {
            id: `Jika Anda mengalami kendala mengakses fitur Pro setelah pembayaran berhasil, hubungi kami di ${LEGAL_OPERATOR.supportEmail} beserta bukti atau ID transaksi dari penyedia pembayaran.`,
            en: `If you encounter problems reaching Pro features after a successful payment, contact us at ${LEGAL_OPERATOR.supportEmail} with your transaction proof or provider transaction ID.`,
          },
        ],
      },
      CONTACT,
    ],
  },

  support: {
    slug: "support",
    title: { id: "Kontak", en: "Contact" },
    summary: {
      id: "Cara menghubungi kami dan mempercepat penanganan masalah Anda.",
      en: "How to reach us and get your problem handled faster.",
    },
    sections: [
      {
        heading: { id: "Hubungi kami", en: "Contact us" },
        paragraphs: [
          {
            id: `Kirim email ke ${LEGAL_OPERATOR.supportEmail}. Sertakan alamat email akun Anda dan, untuk masalah pembayaran, pengenal order atau ID transaksi dari penyedia pembayaran.`,
            en: `Email ${LEGAL_OPERATOR.supportEmail}. Include your account email address and, for payment issues, the order identifier or transaction ID from the payment provider.`,
          },
        ],
      },
      {
        heading: { id: "Masalah yang paling sering", en: "Common problems" },
        paragraphs: [
          {
            id: "Sebagian besar pertanyaan sudah terjawab di halaman berikut.",
            en: "Most questions are already answered on these pages.",
          },
        ],
        items: [
          { id: "Sudah membayar tetapi akses Pro belum aktif: sertakan pengenal transaksi, lalu hubungi kami.", en: "Paid but Pro access is not active yet: include the transaction identifier, then contact us." },
          { id: "Masa akses dan status pembayaran dapat dilihat di halaman Akun.", en: "Your access period and payment status are visible on the Account page." },
          { id: "Aturan pengembalian dana ada di halaman Kebijakan Refund.", en: "The refund rules are on the Refund Policy page." },
          { id: "Pertanyaan tentang data pribadi ada di halaman Kebijakan Privasi.", en: "Personal data questions are covered on the Privacy Policy page." },
        ],
      },
      {
        heading: { id: "Email verifikasi atau reset sandi tidak diterima", en: "Verification or password reset email not received" },
        paragraphs: [
          {
            id: "Periksa folder spam terlebih dahulu. Jika tetap tidak ada, kirim email dari alamat yang Anda daftarkan agar kami dapat memverifikasi kepemilikan akun.",
            en: "Check the spam folder first. If it is still missing, email us from the address you registered so we can verify account ownership.",
          },
        ],
      },
    ],
  },
};

/** The documents in the order the footer lists them. */
export const LEGAL_SLUGS: readonly LegalSlug[] = ["terms", "privacy", "refund", "support"];

export function legalDocument(slug: LegalSlug): LegalDocument {
  return LEGAL_DOCUMENTS[slug];
}

export function bilingualText(value: Bilingual, locale: Locale): string {
  return locale === "id" ? value.id : value.en;
}
