import type { Locale } from "@/core/domain/i18n/locale";

/**
 * Every phrase the interface says, in both languages it speaks.
 *
 * Kept as one table with the two languages side by side rather than as two
 * files. A translation that has drifted from its original is the failure mode
 * of split locale files — nobody reads them together — and here the pair is
 * literally on adjacent lines, so a wrong or missing one is visible in review
 * and provable in a test.
 *
 * Keys are namespaced by where they appear. Placeholders are written `{name}`
 * and filled by `translate`.
 */
export const MESSAGES = {
  // ------------------------------------------------------------------ common
  "common.loading": { id: "Memuat…", en: "Loading…" },
  "common.loadingLive": { id: "Memuat data live…", en: "Loading live data…" },
  "common.error": { id: "Terjadi kesalahan.", en: "Something went wrong." },
  "common.retry": { id: "Coba lagi", en: "Try again" },
  "common.close": { id: "Tutup", en: "Close" },
  "common.all": { id: "Semua", en: "All" },
  "common.free": { id: "Gratis", en: "Free" },
  "common.premium": { id: "Premium", en: "Premium" },
  "common.pro": { id: "Pro", en: "Pro" },
  "common.upgrade": { id: "Upgrade Premium", en: "Upgrade to Premium" },
  "common.unlockPro": { id: "Buka Pro", en: "Unlock Pro" },
  "common.refresh": { id: "Muat ulang", en: "Refresh" },
  "common.notAvailable": { id: "Tidak tersedia", en: "Not available" },
  "data.unavailable": { id: "Data sementara tidak tersedia.", en: "Data temporarily unavailable." },
  "data.stale": { id: "Menampilkan data terakhir; belum diperbarui.", en: "Showing the last available data; not yet updated." },
  "data.lastUpdated": { id: "Terakhir berhasil diperbarui:", en: "Last successful update:" },
  "data.waitingForSetup": { id: "Menunggu setup untuk membuka chart.", en: "Waiting for a setup to open the chart." },

  // --------------------------------------------------------------------- nav
  "nav.dashboard": { id: "Dashboard", en: "Dashboard" },
  "nav.signals": { id: "Signals", en: "Signals" },
  "nav.scanner": { id: "Scanner", en: "Scanner" },
  "nav.pricing": { id: "Pricing", en: "Pricing" },
  "nav.account": { id: "Akun", en: "Account" },
  "nav.more": { id: "Lainnya", en: "More" },
  "nav.primary": { id: "Navigasi utama", en: "Primary navigation" },
  "nav.moreMenu": { id: "Menu lainnya", en: "More menu" },
  "nav.closeMenu": { id: "Tutup menu", en: "Close menu" },
  "nav.openSidebar": { id: "Buka sidebar", en: "Open sidebar" },
  "nav.closeSidebar": { id: "Tutup sidebar", en: "Close sidebar" },
  "nav.dashboardHome": { id: "Dashboard {brand}", en: "{brand} dashboard" },
  "nav.alphaReport": { id: "Alpha Report", en: "Alpha Report" },
  "nav.tokenUnlock": { id: "Token Unlock", en: "Token Unlock" },
  "nav.news": { id: "Berita", en: "News" },
  "nav.comingSoon": { id: "Segera", en: "Coming soon" },

  // ------------------------------------------------------------------ journal
  "news.title": { id: "Berita Kripto", en: "Crypto News" },
  "news.search": { id: "Cari artikel", en: "Search articles" },
  "news.category": { id: "Kategori", en: "Category" },
  "news.categories": { id: "Semua kategori", en: "All categories" },
  "news.empty": { id: "Belum ada artikel", en: "No articles yet" },
  "news.noMatches": { id: "Artikel tidak ditemukan", en: "No matching articles" },
  "news.clear": { id: "Hapus filter", en: "Clear filters" },
  "news.pages": { id: "Navigasi artikel", en: "Article pagination" },
  "news.page": { id: "Halaman {page}", en: "Page {page}" },
  "news.previous": { id: "Sebelumnya", en: "Previous" },
  "news.next": { id: "Berikutnya", en: "Next" },
  "news.more": { id: "Baca juga", en: "More stories" },
  "news.all": { id: "Semua artikel", en: "All articles" },
  "news.copy": { id: "Salin tautan", en: "Copy link" },
  "news.copied": { id: "Tautan disalin", en: "Copied" },
  "news.readTime": { id: "{minutes} menit baca", en: "{minutes} min read" },
  "news.contents": { id: "Daftar isi", en: "In this article" },
  "news.unavailable": { id: "Artikel sementara tidak tersedia", en: "Articles are temporarily unavailable" },

  // ------------------------------------------------------------------ search
  "search.placeholder": {
    id: "Cari coin, pair, atau tempel URL TradingView…",
    en: "Search a coin, a pair, or paste a TradingView URL…",
  },
  "search.short": { id: "Cari", en: "Search" },
  "search.locked": { id: "Cari coin atau pair", en: "Search a coin or pair" },
  "search.submit": { id: "Cari market", en: "Search the market" },

  // ---------------------------------------------------------------- account
  "account.menuOpen": { id: "Buka pengaturan akun", en: "Open account settings" },
  "account.settings": { id: "Pengaturan Akun", en: "Account Settings" },
  "account.adminPanel": { id: "Panel Admin", en: "Admin Panel" },
  "account.signOut": { id: "Keluar", en: "Sign out" },
  "account.signIn": { id: "Masuk", en: "Sign in" },
  "account.signUp": { id: "Daftar", en: "Sign up" },
  "account.loadingSession": { id: "Memuat sesi", en: "Loading session" },
  "account.title": { id: "Akun {brand}", en: "{brand} account" },

  // ------------------------------------------------------------------- plans
  "plan.premiumActive": {
    id: "Premium aktif. Seluruh fitur dan scanner tersedia.",
    en: "Premium is active. Every feature and the full scanner are available.",
  },
  "plan.freeActive": {
    id: "Free aktif. Tiga setup teratas per sisi terbuka untuk Anda.",
    en: "Free is active. The top three setups on each side are open to you.",
  },
  "plan.signedOut": {
    id: "Masuk untuk mengaktifkan Premium dan membuka seluruh signals.",
    en: "Sign in to activate Premium and open every signal.",
  },
  "plan.cardTitle": { id: "Paket {plan}", en: "{plan} plan" },
  // What each locked feature is, said in the reader's language. The keys match
  // `FeatureKey` so the overlay looks one up rather than carrying a copy.
  "feature.entryBreakdown": {
    id: "Level entry, target, dan invalidation",
    en: "Entry, target and invalidation levels",
  },
  "feature.convictionDetail": {
    id: "Rincian skor confidence",
    en: "The confidence score, broken down",
  },
  "feature.scannerExtended": {
    id: "Daftar peluang scanner selengkapnya",
    en: "The full list of scanner opportunities",
  },
  "feature.signals": {
    id: "Signals: setup supply dan demand langsung di seluruh papan",
    en: "Signals: live supply and demand setups across the whole board",
  },
  "feature.symbolSearch": {
    id: "Cari coin mana pun di papan",
    en: "Search any coin on the board",
  },

  // ----------------------------------------------------------------- sidebar
  "sidebar.proTitle": { id: "Paket Pro", en: "Pro plan" },
  "sidebar.proBody": {
    id: "Paket Pro aktif. Seluruh fitur dan scanner terbuka.",
    en: "Pro is active. Every feature and the full scanner are open.",
  },
  "sidebar.freeTitle": { id: "Paket Free", en: "Free plan" },
  "sidebar.freeBody": {
    id: "Tiga setup teratas per sisi. Buka Pro untuk seluruh papan.",
    en: "The top three setups on each side. Unlock Pro for the whole board.",
  },
  "sidebar.guestBody": {
    id: "Masuk untuk menyimpan preferensi dan berlangganan Pro.",
    en: "Sign in to keep your preferences and to subscribe to Pro.",
  },

  // ---------------------------------------------------------------- language
  "language.title": { id: "Bahasa", en: "Language" },
  "theme.label": { id: "Tema", en: "Theme" },

  // --------------------------------------------------------------- dashboard
  "dashboard.topSetups": { id: "Peluang Teratas", en: "Top Opportunities" },
  "dashboard.marketOverview": { id: "Ringkasan Pasar", en: "Market Overview" },

  "dashboard.scanning": { id: "Memindai…", en: "Scanning…" },
  "dashboard.noSetups": {
    id: "Belum ada setup yang menunggu entry.",
    en: "No setups are awaiting entry right now.",
  },
  "dashboard.noneAboveThreshold": {
    id: "Belum ada setup dengan confidence di atas {threshold}%.",
    en: "No setup is above {threshold}% confidence yet.",
  },

  // ------------------------------------------------------------------- zones
  "zones.demand": { id: "Zona Demand (Beli)", en: "Demand Zones (Buy)" },
  "zones.supply": { id: "Zona Supply (Jual)", en: "Supply Zones (Sell)" },
  "zones.scanAll": { id: "Scan Semua", en: "Scan All" },
  "zones.setupCount": { id: "{count} setup", en: "{count} setups" },
  "zones.moreSetups": { id: "{count} setup tambahan", en: "{count} more setups" },
  "zones.seeAll": { id: "Lihat semua ({count})", en: "See all ({count})" },
  "zones.pair": { id: "PAIR", en: "PAIR" },
  "zones.volume24h": { id: "VOLUME 24J", en: "24H VOLUME" },
  "zones.status": { id: "STATUS", en: "STATUS" },
  "zones.confidence": { id: "CONFIDENCE", en: "CONFIDENCE" },
  "zones.empty": { id: "Belum ada zona di sisi ini.", en: "No zone on this side yet." },
  "zones.noneAboveThreshold": {
    id: "Belum ada zona dengan confidence di atas {threshold}%.",
    en: "No zone is above {threshold}% confidence yet.",
  },

  // --------------------------------------------------------------- direction
  "direction.long": { id: "LONG", en: "LONG" },
  "direction.short": { id: "SHORT", en: "SHORT" },
  "direction.demandZone": { id: "Zona Demand", en: "Demand Zone" },
  "direction.supplyZone": { id: "Zona Supply", en: "Supply Zone" },
  "trend.bullish": { id: "bullish", en: "bullish" },
  "trend.bearish": { id: "bearish", en: "bearish" },
  "trend.neutral": { id: "netral", en: "neutral" },
  "level.Entry": { id: "Entry", en: "Entry" },
  "level.Target 1": { id: "Target 1", en: "Target 1" },
  "level.Target 2": { id: "Target 2", en: "Target 2" },
  "level.Invalidation (SL)": { id: "Invalidation (SL)", en: "Invalidation (SL)" },
  "pattern.Demand Zone": { id: "Zona Demand", en: "Demand Zone" },
  "pattern.Supply Zone": { id: "Zona Supply", en: "Supply Zone" },
  "pattern.No Zone Setup": { id: "Belum Ada Setup Zona", en: "No Zone Setup" },

  // ------------------------------------------------------------------ status
  "status.Verification pending": { id: "Menunggu verifikasi", en: "Verification pending" },
  "status.Limit Order": { id: "Limit Order", en: "Limit Order" },
  "status.Filled": { id: "Terisi", en: "Filled" },
  "status.Running": { id: "Berjalan", en: "Running" },
  "status.Target 1 reached": { id: "Target 1 tercapai", en: "Target 1 reached" },
  "status.Target 2 reached": { id: "Target 2 tercapai", en: "Target 2 reached" },
  "status.Invalidated (SL hit)": { id: "Batal (SL kena)", en: "Invalidated (SL hit)" },
  "status.Missed": { id: "Terlewat", en: "Missed" },

  // -------------------------------------------------------------------- plan
  "plan.tradingPlan": { id: "Rencana Trading", en: "Trading Plan" },
  "plan.confidence": { id: "CONFIDENCE", en: "CONFIDENCE" },
  "plan.riskLevel": { id: "TINGKAT RISIKO", en: "RISK LEVEL" },
  "plan.priceChangeFromEntry": { id: "Persentase perubahan harga dari entry", en: "Price change from entry (%)" },
  "plan.breakdown": { id: "RINCIAN TRADE", en: "TRADE BREAKDOWN" },
  "plan.entry": { id: "Entry", en: "Entry" },
  "plan.target1": { id: "Target 1", en: "Target 1" },
  "plan.target2": { id: "Target 2", en: "Target 2" },
  "plan.stopLoss": { id: "Invalidation (SL)", en: "Invalidation (SL)" },
  "plan.riskReward": { id: "Rasio Risk-Reward", en: "Risk-Reward Ratio" },
  "plan.noSetup": { id: "Belum Ada Setup Zona", en: "No Zone Setup" },
  "plan.noSetupHint": {
    id: "Belum ada zona yang memenuhi syarat pada interval ini.",
    en: "No zone meets the conditions on this interval yet.",
  },
  "plan.reasoning": { id: "Analisis Teknikal & Alasan", en: "Technical Analysis & Reasoning" },

  // ------------------------------------------------------------------- risk
  "risk.low": { id: "rendah", en: "low" },
  "risk.medium": { id: "sedang", en: "medium" },
  "risk.high": { id: "tinggi", en: "high" },

  // ------------------------------------------------------------------- chart
  "chart.analyzedAt": { id: "Dianalisis {date}", en: "Analyzed {date}" },
  "chart.download": { id: "Unduh", en: "Download" },
  "chart.live": { id: "LIVE", en: "LIVE" },
  "chart.offline": { id: "OFFLINE", en: "OFFLINE" },
  "chart.connectionLive": { id: "Live", en: "Live" },
  "chart.connectionPolling": { id: "Diperbarui berkala", en: "Updating periodically" },
  "chart.connectionReconnecting": { id: "Menghubungkan kembali", en: "Reconnecting" },
  "chart.connectionDelayed": { id: "Data tertunda", en: "Data delayed" },
  "chart.historyUnavailable": { id: "Riwayat candle belum selesai dimuat; chart saat ini tetap tersedia.", en: "Historical candles could not finish loading; current chart remains available." },
  "chart.setupLoading": { id: "Memeriksa rencana trading yang diterbitkan…", en: "Checking the published trading plan…" },
  "chart.setupLocal": { id: "Analisis belum diterbitkan. Belum ada rencana trading terbit untuk coin ini.", en: "Unpublished analysis. No published trading plan is available for this coin." },
  "chart.setupVerifying": {
    id: "Status setup masih menunggu verifikasi. Level entry, target, dan stop loss tetap sesuai rencana awal.",
    en: "Setup status is awaiting verification. Entry, targets and stop loss still show the original levels.",
  },
  "chart.setupRetained": {
    id: "Status terbaru belum dapat diverifikasi. Grafik menampilkan level terakhir yang tersimpan.",
    en: "The latest status could not be verified. The chart shows the last saved levels.",
  },
  "chart.setupUnavailable": { id: "Rencana trading belum dapat diverifikasi. Level trading disembunyikan sampai verifikasi berhasil.", en: "The trading plan could not be verified. Trade levels are hidden until verification succeeds." },
  "chart.setupMismatched": { id: "Rencana trading terbit menggunakan timeframe lain. Pilih timeframe rencana untuk melihat levelnya.", en: "The published trading plan uses another timeframe. Select that timeframe to view its levels." },
  "chart.setupLegacy": { id: "Sumber setup lama belum tercatat. Status tersimpan belum terverifikasi; evaluasi hasil live ditangguhkan.", en: "This older setup has no recorded source. Its stored status is unverified; live outcome evaluation is paused." },
  "chart.sourceUnverified": { id: "Sumber belum terverifikasi", en: "Source unverified" },
  "chart.legacySetups": { id: "Beberapa setup lama belum memiliki sumber terverifikasi. Status yang ditampilkan adalah status terakhir tersimpan.", en: "Some older setups have unverified sources. Their displayed statuses are the last recorded ones." },
  "chart.loadMore": { id: "Muat riwayat lebih lama", en: "Load older history" },
  "chart.downloadTitle": {
    id: "Unduh chart dan rencana trading sebagai gambar",
    en: "Download the chart and its trading plan as an image",
  },
  "chart.downloadWorking": { id: "Menyiapkan…", en: "Preparing…" },
  "chart.downloadDone": { id: "Tersimpan", en: "Saved" },
  "chart.downloadFailed": { id: "Gagal", en: "Failed" },
  "chart.imageFailed": { id: "Gambar gagal dibuat.", en: "The image could not be produced." },

  // ----------------------------------------------------------------- pricing
  "pricing.title": { id: "Pilih paket CoinSecret", en: "Choose your CoinSecret plan" },
  "pricing.differences": { id: "Hanya perbedaan", en: "Differences only" },
  "pricing.support": { id: "Hubungi kami", en: "Contact us" },
  "pricing.periodHint": {
    id: "Harga per bulan dibulatkan. Bayar total periode pilihanmu di muka, tanpa perpanjangan otomatis.",
    en: "Monthly prices are rounded. You pay the full amount for your chosen period up front with no automatic renewal.",
  },
  "pricing.startFree": { id: "Mulai Gratis", en: "Start for Free" },
  "pricing.subscribe": { id: "Berlangganan", en: "Subscribe" },
  "pricing.benefits": { id: "Manfaat", en: "Benefits" },
  "pricing.subhead": {
    id: "Kedua paket menyertakan analisis teknikal, skor confidence, dan sentimen pasar.",
    en: "Both plans include technical analysis, confidence scores and market sentiment.",
  },
  "pricing.periodGroup": { id: "Periode langganan", en: "Billing period" },
  "pricing.unavailable": {
    id: "Harga belum dikonfigurasi. Hubungi administrator.",
    en: "Pricing is not configured yet. Contact the administrator.",
  },
  "pricing.period.monthly": { id: "Bulanan", en: "Monthly" },
  "pricing.period.sixMonth": { id: "6 Bulan", en: "6 Months" },
  "pricing.period.annual": { id: "Tahunan", en: "Annual" },
  "pricing.savings": { id: "Hemat {percent}%", en: "Save {percent}%" },
  "pricing.freeBlurb": {
    id: "Pelajari zona dan rencana trading untuk beberapa koin pilihan.",
    en: "Explore zones and trading plans for a selection of coins.",
  },
  "pricing.forever": { id: "Selamanya", en: "Forever" },
  "pricing.currentPlan": { id: "Paket Anda saat ini", en: "Your current plan" },
  "pricing.includedInPro": { id: "Termasuk dalam Pro", en: "Included in Pro" },
  "pricing.registerFree": { id: "Daftar gratis", en: "Sign up free" },
  "pricing.popular": { id: "Populer", en: "Popular" },
  "pricing.proBlurb": {
    id: "Akses semua koin dan rencana trading yang terbit di CoinSecret.",
    en: "View every coin and trading plan published on CoinSecret.",
  },
  "pricing.perMonth": { id: "/bulan", en: "/month" },
  "pricing.billedMonthly": { id: "Ditagih tiap bulan", en: "Billed monthly" },
  "pricing.billedSix": { id: "Ditagih {total} per 6 bulan", en: "Billed {total} every 6 months" },
  "pricing.billedAnnual": { id: "Ditagih {total} per tahun", en: "Billed {total} per year" },
  "pricing.best": { id: "Paling hemat", en: "Best value" },
  "pricing.noAutoRenew": { id: "tanpa perpanjangan otomatis", en: "no automatic renewal" },
  "pricing.signInToSubscribe": { id: "Masuk untuk berlangganan", en: "Sign in to subscribe" },
  "pricing.proActive": { id: "Pro aktif", en: "Pro is active" },
  "pricing.activeUntil": { id: "Berlaku sampai {date}", en: "Active until {date}" },
  "pricing.payVia": { id: "Bayar {total} melalui {provider}", en: "Pay {total} via {provider}" },
  "pricing.checkoutFailed": {
    id: "Checkout tidak dapat dibuat.",
    en: "The checkout could not be created.",
  },
  "pricing.checkoutOffline": {
    id: "Checkout tidak dapat dibuat. Periksa koneksi Anda.",
    en: "The checkout could not be created. Check your connection.",
  },
  "pricing.included": { id: "Termasuk", en: "Included" },
  "pricing.notIncluded": { id: "Tidak termasuk", en: "Not included" },
  "pricing.comparison": { id: "Perbandingan lengkap", en: "Full comparison" },
  "pricing.capabilityColumn": { id: "Kemampuan", en: "Capability" },

  // ------------------------------------------------------------ capabilities
  "capability.coins": { id: "Coin dan token", en: "Coins and tokens" },
  "capability.tradingPlan": { id: "Rencana trading", en: "Trading plan" },
  "capability.reasoning": {
    id: "Analisis teknikal & alasan",
    en: "Technical analysis & reasoning",
  },
  "capability.confidence": { id: "Skor confidence", en: "Confidence score" },
  "capability.marketContext": { id: "Konteks pasar", en: "Market context" },
  "capability.marketSentiment": { id: "Sentimen pasar", en: "Market sentiment" },
  "capability.limited": { id: "Terbatas", en: "Limited" },
  "capability.full": { id: "Akses penuh", en: "Full access" },

  // ----------------------------------------------------------------- signals
  "signals.filter.all": { id: "Semua", en: "All" },
  "signals.filter.ready": { id: "Siap Entry", en: "Ready for Entry" },
  "signals.filter.near": { id: "Dekat Entry", en: "Near Entry" },
  "signals.filter.running": { id: "Berjalan", en: "Running" },
  "signals.filter.target": { id: "TP1 Tercapai", en: "TP1 Reached" },
  "signals.archive.empty": { id: "Belum ada setup di sini.", en: "No setups here yet." },
  "signals.archive.error": { id: "Riwayat belum bisa dimuat.", en: "Could not load history." },
  "signals.archive.published": { id: "Terbit", en: "Published" },
  "signals.archive.info": { id: "Setup selesai, diurutkan menurut waktu terbit (WIB).", en: "Closed setups by publication time (GMT+7)." },
  "signals.archive.missed": { id: "Setup yang berakhir tanpa entry terkonfirmasi. Waktu terbit dalam WIB.", en: "Setups that ended without confirmed entry. Publication times in GMT+7." },
  "signals.archive.previous": { id: "Sebelumnya", en: "Previous" },
  "signals.archive.next": { id: "Berikutnya", en: "Next" },
  "signals.filter.history": { id: "Riwayat", en: "History" },
  "signals.filter.missed": { id: "Terlewat", en: "Missed" },
  "signals.filterHint": {
    id: "Harga saat pemindaian berjarak maksimal {percent}% dari entry.",
    en: "The last scanned price was within {percent}% of entry.",
  },
  "signals.filteredEmpty": { id: "Tidak ada setup yang sesuai.", en: "No matching setups." },
  "signals.verifying": { id: "Menunggu verifikasi", en: "Verification pending" },
  "signals.delayed": { id: "Data tertunda. Pemindaian terakhir {time}.", en: "Delayed data. Last scan at {time}." },
  "signals.expired": {
    id: "Peluang entry disembunyikan hingga data diperbarui.",
    en: "Entry opportunities are hidden until data updates.",
  },
  "signals.longSetup": { id: "Setup Long", en: "Long Setup" },
  "signals.shortSetup": { id: "Setup Short", en: "Short Setup" },
  "signals.locked": { id: "Signal Terkunci", en: "Signal Locked" },
  "signals.lockedBody": {
    id: "Signals lengkap tersedia pada paket Pro.",
    en: "Full signals are available in the Pro package.",
  },
  "signals.lockedHint": {
    id: "Upgrade melalui halaman Akun & Billing.",
    en: "Upgrade from the Account & Billing page.",
  },

  // ----------------------------------------------------------------- scanner
  "scanner.title": { id: "Market Scanner", en: "Market Scanner" },
  "scanner.subtitle": {
    id: "Urutan berdasarkan confidence. Grafik kecil menampilkan pergerakan harga 24 jam.",
    en: "Sorted by confidence. Mini charts show the past 24 hours.",
  },

  // -------------------------------------------------------------------- auth
  "auth.signInTitle": { id: "Masuk ke akun", en: "Sign in to your account" },
  "auth.signUpTitle": { id: "Buat akun baru", en: "Create an account" },
  "auth.signInBlurb": {
    id: "Lanjutkan ke dashboard CoinSecret.",
    en: "Carry on to the CoinSecret dashboard.",
  },
  "auth.signUpBlurb": {
    id: "Verifikasi email terlebih dahulu untuk mengaktifkan akun Anda.",
    en: "Verify your email first to activate your account.",
  },
  "auth.verifyEmailNotice": {
    id: "Jika alamat ini dapat didaftarkan, kode verifikasi telah dikirim. Periksa kotak masuk dan spam sebelum login.",
    en: "If this address can be registered, a verification code has been sent. Check your inbox and spam before signing in.",
  },
  "auth.verifyTitle": { id: "Verifikasi email", en: "Verify your email" },
  "auth.verifyCodeHelp": {
    id: "Masukkan kode 6 angka dari email. Kode berlaku 5 menit.",
    en: "Enter the 6-digit code from your email. It expires in 5 minutes.",
  },
  "auth.verifyCodePlaceholder": { id: "Kode 6 angka", en: "6-digit code" },
  "auth.resendCode": { id: "Kirim ulang kode", en: "Resend code" },
  "auth.codeSent": { id: "Jika akun tersedia, kode baru telah dikirim. Periksa kotak masuk dan spam.", en: "If the account exists, a new code has been sent. Check your inbox and spam." },
  "auth.verifyCodeError": { id: "Kode verifikasi tidak valid atau kedaluwarsa.", en: "The verification code is invalid or expired." },
  "auth.verifySuccess": { id: "Email berhasil diverifikasi. Silakan login untuk masuk.", en: "Your email has been verified. Sign in to continue." },
  "auth.verifySubmit": { id: "Verifikasi email", en: "Verify email" },
  "auth.name": { id: "Nama", en: "Name" },
  "auth.email": { id: "Email", en: "Email" },
  "auth.password": { id: "Password", en: "Password" },
  "auth.confirmPassword": { id: "Ulangi password", en: "Confirm password" },
  "auth.passwordMismatch": { id: "Kedua password tidak sama.", en: "The passwords do not match." },
  "auth.holdToViewPassword": { id: "Tahan untuk melihat password", en: "Hold to view password" },
  "auth.forgotPassword": { id: "Lupa password?", en: "Forgotten your password?" },
  "auth.noAccount": { id: "Belum memiliki akun?", en: "No account yet?" },
  "auth.haveAccount": { id: "Sudah memiliki akun?", en: "Already have an account?" },
  "auth.failed": { id: "Autentikasi gagal.", en: "Authentication failed." },
  "auth.googleContinue": { id: "Lanjutkan dengan Google", en: "Continue with Google" },
  "auth.googleLink": { id: "Hubungkan akun Google", en: "Link Google account" },
  "auth.googleLinked": { id: "Akun Google terhubung.", en: "Google account linked." },
  "auth.googleFailed": { id: "Google gagal masuk. Jika sudah punya akun CoinSecret, masuk dengan email lalu hubungkan Google di pengaturan akun.", en: "Google sign-in failed. If you already have a CoinSecret account, sign in by email and link Google in account settings." },
  "auth.googleLinkFailed": { id: "Google gagal dihubungkan. Pilih akun Google terverifikasi dengan email yang sama.", en: "Google linking failed. Choose a verified Google account with the same email." },
  "auth.unavailable": { id: "Layanan login sementara tidak tersedia. Silakan coba lagi sebentar.", en: "Sign-in is temporarily unavailable. Please try again shortly." },

  // ----------------------------------------------------------------- billing
  "billing.title": { id: "Akun & Tagihan", en: "Account & Bill" },
  "billing.proTitle": { id: "CoinSecret Pro", en: "CoinSecret Pro" },
  "billing.subtitle": {
    id: "Kelola identitas dan paket CoinSecret Anda.",
    en: "Manage your identity and CoinSecret packages.",
  },
  "avatar.title": { id: "Foto profil", en: "Profile picture" },
  "avatar.upload": { id: "Unggah foto", en: "Upload photo" },
  "avatar.bull": { id: "Banteng", en: "Bull" },
  "avatar.bear": { id: "Beruang", en: "Bear" },
  "avatar.whale": { id: "Paus", en: "Whale" },
  "avatar.save": { id: "Simpan foto", en: "Save picture" },
  "avatar.cancel": { id: "Batal", en: "Cancel" },
  "avatar.reset": { id: "Gunakan inisial", en: "Use initials" },
  "avatar.saved": { id: "Foto profil disimpan.", en: "Profile picture saved." },
  "avatar.invalid": { id: "Pilih foto JPG, PNG, atau WebP hingga 8 MB dan 20 megapiksel.", en: "Choose a still JPG, PNG or WebP up to 8 MB and 20 megapixels." },
  "avatar.failed": { id: "Foto belum tersimpan. Coba lagi.", en: "Could not save your picture. Try again." },
  "billing.profile": { id: "Profil", en: "Profile" },
  "profile.username": { id: "Nama pengguna", en: "Username" },
  "profile.nameHint": { id: "Nama tampilan di CoinSecret. Anda tetap masuk dengan email.", en: "Your display name on CoinSecret. Keep using your email to sign in." },
  "profile.save": { id: "Simpan nama", en: "Save username" },
  "profile.saved": { id: "Nama pengguna disimpan.", en: "Username saved." },
  "profile.invalid": { id: "Gunakan 2–80 karakter, termasuk huruf atau angka. Hindari tanda < dan >.", en: "Use 2–80 characters with at least one letter or number. Avoid < and >." },
  "profile.failed": { id: "Nama belum tersimpan. Coba lagi.", en: "Could not save your username. Try again." },
  "profile.security": { id: "Keamanan akun", en: "Account security" },
  "profile.passwordHint": { id: "Gunakan 10–128 karakter. Perangkat lain akan keluar otomatis.", en: "Use 10–128 characters. Other devices will be signed out." },
  "profile.passwordInvalid": { id: "Gunakan 10–128 karakter. Password tidak boleh hanya berisi spasi.", en: "Use 10–128 characters. A password cannot contain only spaces." },
  "profile.passwordReused": { id: "Gunakan password yang berbeda dari sebelumnya.", en: "Choose a different password." },
  "profile.wrongPassword": { id: "Password saat ini salah. Coba lagi.", en: "The current password is incorrect. Try again." },
  "profile.tooMany": { id: "Terlalu banyak percobaan. Coba lagi dalam beberapa menit.", en: "Too many attempts. Try again in a few minutes." },
  "profile.signInAgain": { id: "Sesi berakhir. Silakan masuk lagi.", en: "Your session expired. Sign in again." },
  "profile.setPassword": { id: "Buat password", en: "Set a password" },
  "profile.verifyPassword": { id: "Verifikasi email untuk membuat password jika ingin masuk tanpa Google.", en: "Verify your email to set a password if you want to sign in without Google." },
  "profile.historyFailed": { id: "Riwayat pembayaran tidak tersedia.", en: "Payment history is unavailable." },
  "billing.role": { id: "Role", en: "Role" },
  "billing.plan": { id: "Paket", en: "Plan" },
  "billing.verified": { id: "Terverifikasi", en: "Verified" },
  "billing.unverified": { id: "Belum terverifikasi", en: "Not verified" },
  "billing.changePassword": { id: "Ubah Password", en: "Change Password" },
  "billing.currentPassword": { id: "Password saat ini", en: "Current password" },
  "billing.newPassword": { id: "Password baru", en: "New password" },
  "billing.forgotPasswordHelp": { id: "Lupa password saat ini? Verifikasi melalui email:", en: "Forgot your current password? Verify by email:" },
  "billing.savePassword": { id: "Simpan password", en: "Save password" },
  "billing.passwordChanged": { id: "Password berhasil diubah.", en: "Your password was changed." },
  "billing.passwordFailed": { id: "Password gagal diubah.", en: "The password could not be changed." },
  "billing.proPitch": {
    id: "Seluruh coin dan seluruh trading plan, tanpa batas pencarian.",
    en: "All coins and all trading plans, with unlimited search.",
  },
  "billing.perMonthAnnual": {
    id: "/ bulan pada paket tahunan",
    en: "/ month on the annual plan",
  },
  "billing.proActive": { id: "Pro aktif.", en: "Pro is active." },
  "billing.trialActive": { id: "Trial Pro Anda aktif.", en: "Your Pro trial is active." },
  "auth.trialHint": { id: "Dapatkan akses Pro gratis selama {days} hari sejak pendaftaran. Verifikasi email diperlukan.", en: "Get {days} days of free Pro access from registration. Email verification is required." },
  "billing.accessUntil": { id: "Akses berakhir: {date}", en: "Access expires: {date}" },
  "billing.seePlans": { id: "Lihat paket", en: "See the plans" },
  "billing.history": { id: "Riwayat Pembayaran", en: "Payment History" },
  "billing.noPayments": { id: "Belum ada pembayaran.", en: "No payments yet." },

  // ---------------------------------------------------------- market context
  // Each explanation states the measurement first and what a move in it
  // implies second, so a reader can stop after one sentence and still be
  // better off.
  "metric.dom": {
    id: "Bagian dari total kapitalisasi pasar kripto yang dipegang Bitcoin. Ketika angkanya naik, modal cenderung berpindah dari altcoin ke Bitcoin.",
    en: "Bitcoin's share of the whole crypto market capitalisation. When it rises, money tends to be moving out of altcoins and into Bitcoin.",
  },
  "metric.funding": {
    id: "Biaya berkala yang dibayarkan antar pemegang posisi perpetual. Nilai positif berarti posisi beli membayar posisi jual, tanda pasar sedang condong ke arah beli.",
    en: "The periodic fee perpetual holders pay each other. A positive value means longs are paying shorts, which says the market is leaning long.",
  },
  "metric.oi": {
    id: "Nilai seluruh posisi futures yang masih terbuka. Kenaikan yang searah dengan harga menunjukkan tren ditopang modal baru, bukan sekadar penutupan posisi lama.",
    en: "The value of every futures position still open. Rising alongside price means the move is carried by new money rather than by positions being closed.",
  },
  "metric.fng": {
    id: "Indeks sentimen pasar berskala 0 sampai 100 dari Alternative.me. Angka rendah menandakan pasar cenderung takut, angka tinggi menandakan pasar cenderung serakah.",
    en: "A 0-to-100 market sentiment index from Alternative.me. Low readings say the market is fearful, high ones that it is greedy.",
  },
  "metric.unavailableNote": {
    id: "Sumber datanya sedang tidak dapat dijangkau.",
    en: "Its data source cannot be reached right now.",
  },
  "metric.unavailable": { id: "Data tidak tersedia", en: "Data unavailable" },
  "rail.marketContext": { id: "Konteks Pasar", en: "Market Context" },
  "rail.sentimentHelp": {
    id: "Indeks Fear & Greed mengukur suasana pasar dari 0 (sangat takut) sampai 100 (sangat optimistis).",
    en: "The Fear & Greed index measures market sentiment from 0 (extreme fear) to 100 (extreme greed).",
  },
  "rail.confidenceHelp": {
    id: "Skor kualitas setup di grafik yang dipilih. Lebar zona, kesegaran, dan jumlah sentuhan memengaruhi skor. Skor ini tidak menyatakan peluang profit.",
    en: "Setup quality for the selected chart. Zone width, freshness and prior touches affect this score. It does not predict the probability of profit.",
  },
  "plan.rewardHelp": {
    id: "Membandingkan jarak entry ke stop loss dengan jarak entry ke target akhir. Rasio 1 : 2 berarti jarak target dua kali jarak stop loss.",
    en: "Compares the distance from entry to the stop with the distance to the final target. At 1 : 2, the target is twice as far away as the stop.",
  },
  "signals.filterHelp": {
    id: "Siap Entry menampilkan limit order yang masih menunggu harga. Dekat Entry menyaring yang berjarak hingga {percent}% dari entry. Berjalan menampilkan setup yang sudah terisi.",
    en: "Ready for Entry shows pending limit orders. Near Entry narrows them to within {percent}% of entry. Running includes filled and running setups.",
  },
  "rail.marketSentiment": { id: "Sentimen Pasar", en: "Market Sentiment" },
  "rail.indexScale": { id: "Skala Indeks", en: "Index Scale" },
  "rail.sentimentUnavailable": {
    id: "Data Fear & Greed belum tersedia.",
    en: "Fear & Greed data is not available yet.",
  },
  "scan.partialFailure": {
    id: "{count} simbol gagal dipindai.",
    en: "{count} symbols could not be scanned.",
  },
  "rail.convictionScore": { id: "Skor Keyakinan", en: "Conviction Score" },
  "rail.confidenceScore": { id: "Skor Confidence", en: "Confidence Score" },
  "rail.waitingForData": { id: "Menunggu data live", en: "Waiting for live data" },
  "grade.A": { id: "Setup berkualitas tinggi", en: "High quality setup" },
  "grade.B": { id: "Setup layak dipertimbangkan", en: "Worth considering" },
  "grade.C": { id: "Setup marjinal", en: "Marginal setup" },
  "grade.D": { id: "Setup lemah", en: "Weak setup" },
  "grade.F": { id: "Setup tidak direkomendasikan", en: "Not recommended" },
  "conviction.zoneQuality": { id: "Kualitas Zona", en: "Zone Quality" },
  "conviction.zoneFreshness": { id: "Kesegaran Zona", en: "Zone Freshness" },
  "conviction.touchPenalty": { id: "Penalti Sentuhan", en: "Touch Penalty" },
  "conviction.baseScore": { id: "Skor Dasar", en: "Base Score" },
  "conviction.quality": {
    id: "Semakin sempit zona dibandingkan rentang rata-rata candle, semakin tinggi poinnya, hingga 26 poin.",
    en: "Narrower zones relative to the average candle range earn more points, up to 26.",
  },
  "conviction.freshness": {
    id: "Zona yang belum diuji mendapat 22 poin. Zona yang sudah diuji mendapat 8 poin. Zona yang ditembus tidak mendapat poin tambahan.",
    en: "An untouched zone earns 22 points, a tested zone earns 8, and a broken zone earns none.",
  },
  "conviction.touches": {
    id: "Pengurangan skor akibat retest zona. Setiap sentuhan mengurangi 5 poin.",
    en: "What retests take off the score. Each touch costs 5 points.",
  },
  "conviction.base": {
    id: "Setiap zona dimulai dengan 42 poin sebelum penyesuaian.",
    en: "Each zone starts with 42 points before adjustments.",
  },

  // ------------------------------------------------------------ error states
  "error.pageFailed": { id: "Halaman tidak dapat dimuat.", en: "This page could not load." },
  "error.pageFailedBody": {
    id: "Gangguan dapat berasal dari koneksi atau layanan data pasar.",
    en: "The trouble may be your connection or the market data service.",
  },
  "error.reference": { id: "Referensi: {digest}", en: "Reference: {digest}" },
  "error.notFound": { id: "Halaman tidak ditemukan.", en: "Page not found." },
  "error.notFoundBody": {
    id: "Alamat tidak tersedia pada CoinSecret.",
    en: "There is nothing at this address on CoinSecret.",
  },
  "error.backHome": { id: "Kembali ke dashboard", en: "Back to the dashboard" },
  "loading.app": { id: "Memuat CoinSecret…", en: "Loading CoinSecret…" },

  // ---------------------------------------------------------------- recovery
  "recovery.forgotTitle": { id: "Lupa password", en: "Forgotten password" },
  "recovery.resetTitle": { id: "Atur password baru", en: "Set a new password" },
  "recovery.forgotBlurb": {
    id: "Masukkan email akun Anda. Kami akan mengirim kode 6 angka; tetap di halaman ini untuk mengganti password.",
    en: "Enter your account email. We will send a 6-digit code; stay on this page to reset your password.",
  },
  "recovery.resetBlurb": { id: "Masukkan kode 6 angka dari email dan password baru minimal 10 karakter. Kode berlaku 5 menit.", en: "Enter the 6-digit email code and a new password of at least 10 characters. The code expires in 5 minutes." },
  "recovery.requestFailed": { id: "Permintaan gagal.", en: "The request failed." },
  "recovery.linkSent": {
    id: "Jika akun tersedia, kode reset telah dikirim.",
    en: "If an account exists, a reset code has been sent.",
  },
  "recovery.badToken": { id: "Masukkan kode reset 6 angka yang valid.", en: "Enter a valid 6-digit reset code." },
  "recovery.codePlaceholder": { id: "Kode reset 6 angka", en: "6-digit reset code" },
  "recovery.sendLink": { id: "Kirim kode reset", en: "Send the reset code" },
  "recovery.backToLogin": { id: "Kembali ke login", en: "Back to sign in" },
  "recovery.resendWait": { id: "Kirim ulang dalam {seconds} detik", en: "Resend in {seconds} seconds" },
  "recovery.changeEmail": { id: "Ganti email", en: "Change email" },
  "recovery.redirecting": {
    id: "Mengalihkan ke halaman login dalam {seconds} detik…",
    en: "Taking you to sign in in {seconds} seconds…",
  },

  // ------------------------------------------------------------------- chart
  "chart.loadingHistory": {
    id: "Memuat histori {page}/{total} · {candles} candle",
    en: "Loading history {page}/{total} · {candles} candles",
  },
  "chart.intervalGroup": { id: "Interval candle", en: "Candle interval" },
  "chart.loadLimit": {
    id: "Batas pemuatan tercapai. Geser ke kiri untuk menambah.",
    en: "The load limit is reached. Scroll left to fetch more.",
  },

  // ------------------------------------------------------------------ admin
  "admin.gatingBlurb": {
    id: "Aturan akses global per paket dari database.",
    en: "Global per-plan access rules, read from the database.",
  },
  "admin.healthBlurb": {
    id: "Status seluruh layanan eksternal CoinSecret.",
    en: "The state of every external service CoinSecret depends on.",
  },
  "admin.recheck": { id: "Cek Ulang", en: "Re-check" },
  "admin.summary": { id: "Ringkasan", en: "Summary" },
  "admin.configReadiness": { id: "Kesiapan konfigurasi", en: "Configuration readiness" },
  "admin.ready": { id: "Siap", en: "Ready" },
  "admin.halted": { id: "Terhenti", en: "Halted" },
  "admin.overviewBlurb": { id: "Data langsung dari PostgreSQL.", en: "Read live from PostgreSQL." },
  "admin.allStatuses": { id: "Semua status", en: "All statuses" },
  "admin.paymentsBlurb": {
    id: "Status pembayaran berasal dari webhook penyedia pembayaran.",
    en: "Payment status comes from the payment provider's webhook.",
  },
  "admin.scanNow": { id: "Scan Sekarang", en: "Scan Now" },
  "admin.resultsFailed": { id: "Gagal memuat hasil.", en: "The results could not be loaded." },
  "admin.usersBlurb": {
    id: "Role dan paket dikelola terpisah.",
    en: "Role and plan are managed separately.",
  },
  "admin.direction": { id: "Arah", en: "Direction" },
  "analysis.searchSymbol": { id: "Cari simbol…", en: "Search a symbol…" },
  "admin.image": { id: "Gambar", en: "Image" },
  "admin.finished": { id: "Selesai", en: "Finished" },

  // ----------------------------------------------------------------- landing
  "landing.home": { id: "Beranda CoinSecret", en: "CoinSecret home" },
  "landing.launchApp": { id: "Buka Aplikasi", en: "Launch App" },
  "landing.howItWorks": { id: "Cara kerjanya", en: "How it works" },
  "landing.nav.about": { id: "Tentang", en: "About" },
  "landing.nav.technologies": { id: "Teknologi", en: "Technologies" },
  "landing.nav.products": { id: "Produk", en: "Products" },
  "landing.nav.buyPremium": { id: "Beli Premium", en: "Buy Premium" },
  "landing.eyebrow": { id: "CoinSecret", en: "CoinSecret" },
  "landing.tryExample": { id: "Lihat contoh setup", en: "Explore a sample setup" },
  "landing.heroA": { id: "Berhenti menyisir chart.", en: "Stop scrolling charts." },
  "landing.heroB": { id: "Mulai temukan setup.", en: "Start finding setups." },
  "landing.preview": { id: "Contoh", en: "Example" },
  "landing.direction": { id: "Arah setup", en: "Setup direction" },
  "landing.levels": { id: "Level harga", en: "Price levels" },
  "landing.entryHint": { id: "Entry menandai harga untuk membuka posisi.", en: "Entry marks the planned price for opening a position." },
  "landing.target1Hint": { id: "TP1 adalah target pertama untuk mengambil profit.", en: "TP1 is the first price level for taking profit." },
  "landing.target2Hint": { id: "TP2 adalah target kedua jika harga terus bergerak sesuai rencana.", en: "TP2 is the second target if the move continues." },
  "landing.stopHint": { id: "Stop loss menandai batas risiko pada setup ini.", en: "The stop loss marks where this setup becomes invalid." },
  "landing.dashboardBody": {
    id: "Bandingkan sentimen pasar dan kekuatan zona sebelum membuka chart.",
    en: "Check market sentiment and zone strength before opening a chart.",
  },
  "landing.live": { id: "Live", en: "Live" },
  "landing.nav.features": { id: "Fitur", en: "Features" },
  "landing.getPro": { id: "Ambil Pro {price}/bulan", en: "Get Pro {price}/month" },
  "landing.copyright": { id: "©{year} CoinSecret", en: "©{year} CoinSecret" },
  "landing.aboutBody": {
    id: "Tiap hari trading dimulai dengan cara yang sama: buka pasar, cari setup, susun rencana. CoinSecret mengerjakan dua yang pertama supaya kamu tinggal hadir untuk yang ketiga.",
    en: "Every trading day starts the same way. Open the market, find a setup, build a plan. CoinSecret handles the first two so you only have to show up for the third.",
  },
  "landing.feature.signals": { id: "Signals", en: "Signals" },
  "landing.feature.signalsBody": {
    id: "Temukan setup long dan short, lalu ikuti statusnya dari entry hingga selesai.",
    en: "Find long and short setups and track their progress from entry to close.",
  },
  "landing.feature.alpha": { id: "Alpha Report", en: "Alpha Report" },
  "landing.feature.alphaBody": {
    id: "Riset per aset yang menggabungkan analisis teknikal dan aktivitas on-chain. Tahu apa kata chart dan apa yang sedang dilakukan whale, sebelum pasar bergerak.",
    en: "Per-asset research combining technical analysis and on-chain activity. Know what the chart shows and what whales are doing, before the market moves.",
  },
  "landing.feature.unlock": { id: "Token Unlock", en: "Token Unlock" },
  "landing.feature.unlockBody": {
    id: "Lacak jadwal unlock token yang bisa menggerakkan harga. Tahu kapan pasokan besar masuk pasar sebelum itu terjadi.",
    en: "Track upcoming token unlocks that could affect price. Know when large supply enters the market before it happens.",
  },
  "landing.feature.news": { id: "News", en: "News" },
  "landing.feature.newsBody": {
    id: "Baca berita kripto dan riset pasar dari tim CoinSecret.",
    en: "Read crypto news and market research from the CoinSecret team.",
  },
  "landing.headline": {
    id: "Zona supply dan demand di {pairs} pair, dibaca aturan yang sama setiap kali",
    en: "Supply and demand zones on {pairs} pairs, read by the same rules every time",
  },
  "landing.subhead": {
    id: "CoinSecret memindai pasar untukmu dan menyerahkan rencana trading yang siap dieksekusi.",
    en: "CoinSecret scans the market for you and delivers ready-to-execute trading plans.",
  },
  "landing.disclaimer": {
    id: "Not Financial Advice · DYOR · analisis teknikal berbasis aturan, bukan nasihat investasi",
    en: "Not Financial Advice · DYOR · rule-based technical analysis, not investment advice",
  },

  "landing.about.title": {
    id: "Rencana yang diberikan tidak berubah di tengah jalan",
    en: "A plan you are given does not change halfway through",
  },
  "landing.about.p1.title": { id: "Zona dulu, baru rencana", en: "The zone first, then the plan" },
  "landing.about.p1.body": {
    id: "Aturannya mencari jejak ketidakseimbangan — bar yang meninggalkan sebuah harga dengan cepat — lalu mengukur zonanya. Entry, dua target, dan stop diturunkan dari zona itu, bukan dipilih belakangan.",
    en: "The rules look for where price left a level in a hurry, then measure the zone it left behind. The entry, both targets and the stop all come from that zone rather than being picked afterwards.",
  },
  "landing.about.p2.title": { id: "Terbit sekali, dipegang", en: "Published once, then held" },
  "landing.about.p2.body": {
    id: "Setelah sebuah setup ditampilkan, levelnya tidak dihitung ulang. Detektor boleh melihat zona lain menit berikutnya; yang sudah kamu baca tetap seperti saat kamu membacanya.",
    en: "Once a setup is shown, its levels are never recomputed. The detector may see a different zone a minute later; the one you were handed stays as it was.",
  },
  "landing.about.p3.title": { id: "Diikuti sampai selesai", en: "Followed to the end" },
  "landing.about.p3.body": {
    id: "Statusnya berjalan berurutan: menunggu, terisi, target, atau batal. Yang sudah selesai tidak muncul lagi sebagai peluang baru.",
    en: "Its status walks in order: waiting, filled, target, or void. What has finished does not come back as a fresh opportunity.",
  },

  "landing.tech.title": {
    id: "Tidak ada model yang menebak di baliknya",
    en: "There is no guessing model behind it",
  },
  "landing.tech.rules": { id: "Berbasis aturan, bukan AI", en: "Rule-based, not AI" },
  "landing.tech.rulesBody": {
    id: "Setiap angka di layar bisa ditelusuri ke aturan yang menghasilkannya. Masukan yang sama selalu memberi keluaran yang sama, dan itulah alasan hasilnya bisa diuji.",
    en: "Every number on screen traces back to the rule that produced it. The same input always gives the same output, which is what makes the results testable at all.",
  },
  "landing.tech.data": { id: "Data langsung dari bursa", en: "Exchange data, first hand" },
  "landing.tech.dataBody": {
    id: "Harga, candle, funding rate, dan open interest diambil langsung dari bursa — {pairs} pair pada interval 15 menit dan 1 jam.",
    en: "Prices, candles, funding rate and open interest come straight from the exchange — {pairs} pairs on the fifteen-minute and hourly charts.",
  },
  "landing.tech.lifecycle": { id: "Siklus setup tiga fase", en: "A three-phase setup lifecycle" },
  "landing.tech.lifecycleBody": {
    id: "Wick yang keluar dari zona melewati entry setelah candle dasar mengaktifkan limit. Pengisian dihitung ketika harga kembali menyentuh entry pada candle berikutnya.",
    en: "A wick clearing entry after the base candle activates the limit. A return to entry on a later candle counts as a fill.",
  },
  "landing.tech.archive": { id: "Hasilnya diarsipkan", en: "Outcomes are archived" },
  "landing.tech.archiveBody": {
    id: "Setup yang mencapai target kedua difoto: keadaan saat entry dan hasil akhirnya, pada skala waktu dan harga yang sama.",
    en: "A setup that reaches its second target is photographed: how it looked at entry and how it ended, on one shared time and price scale.",
  },

  "landing.products.title": { id: "Yang bisa kamu buka hari ini", en: "What you can open today" },
  "landing.products.board": { id: "Papan Signals", en: "The Signals board" },
  "landing.products.boardBody": {
    id: "Zona demand dan supply yang sedang hidup, beserta status dan confidence-nya, di seluruh papan.",
    en: "Live demand and supply zones across the whole board, each with its status and confidence.",
  },
  "landing.products.plan": { id: "Rencana trading", en: "The trading plan" },
  "landing.products.planBody": {
    id: "Entry, dua target, level pembatalan, dan rasio risk-reward — digambar pada chart tempat rencananya diukur.",
    en: "Entry, two targets, the invalidation level and the risk-reward ratio — drawn on the chart the plan was measured on.",
  },
  "landing.products.reasoning": { id: "Analisis & alasan", en: "Analysis and reasoning" },
  "landing.products.reasoningBody": {
    id: "Struktur pasar, level kunci, momentum, dan manajemen risiko yang dihitung dari angka setup itu sendiri.",
    en: "Market structure, key levels, momentum and risk management, worked out from that setup's own numbers.",
  },
  "landing.products.scanner": { id: "Market Scanner", en: "The market scanner" },
  "landing.products.scannerBody": {
    id: "Sapuan menyeluruh atas {pairs} pair, diurutkan supaya yang paling layak dilihat berada di atas.",
    en: "A sweep across all {pairs} pairs, ranked so the ones worth a look sit at the top.",
  },

  "landing.pricing.title": {
    id: "Satu paket berbayar, dibayar di muka",
    en: "One paid plan, paid up front",
  },
  "landing.pricing.body": {
    id: "Tidak ada tingkatan tersembunyi dan tidak ada perpanjangan otomatis. Yang dijual adalah jangkauan — seluruh coin dan seluruh rencana — bukan kedalaman analisisnya.",
    en: "No hidden tiers and no automatic renewal. What is sold is reach — every coin and every plan — not the depth of the analysis.",
  },
  "landing.pricing.buy": { id: "Ambil Pro — {total}", en: "Get Pro — {total}" },
  "landing.pricing.note": {
    id: "Pembayaran diproses di halaman akun karena butuh akun. Setelah masa aktif berakhir, akun kembali ke Free dan riwayat pembayarannya tetap tersimpan.",
    en: "Payment is handled on the account page because it needs an account. When the period ends the account returns to Free, and its payment history is kept.",
  },

  "landing.cta.title": { id: "Lihat papannya sekarang", en: "Open the board now" },
  "landing.cta.body": {
    id: "Tidak perlu akun untuk melihat. Paket Free membuka tiga setup teratas di tiap sisi beserta seluruh analisisnya.",
    en: "No account needed to look. The Free plan opens the top three setups on each side, with the full analysis.",
  },

  // ---------------------------------------------------------------- language
  "legal.backHome": { id: "Kembali ke beranda", en: "Back to home" },
  "legal.effective": { id: "Berlaku: {date}", en: "Effective: {date}" },
  "legal.operator": { id: "Operator: {operator} · Hukum: {jurisdiction}", en: "Operator: {operator} · Governing law: {jurisdiction}" },
  "legal.otherDocuments": { id: "Dokumen lain", en: "Other documents" },
  "language.switchTo": { id: "Switch to English", en: "Ganti ke Bahasa Indonesia" },
  "language.current": { id: "ID", en: "EN" },
} as const satisfies Record<string, Record<Locale, string>>;

export type MessageKey = keyof typeof MESSAGES;

/**
 * The message for a setup status, or null when the status is one this table
 * does not know.
 *
 * Statuses are domain values that also happen to be English sentences, so an
 * unknown one still reads acceptably on the page. Falling back to it beats
 * printing a raw key.
 */
/**
 * The message for a value the analysis engine produced — a pattern name, a
 * level label, a trend — or null when this table does not carry it.
 *
 * The engine speaks in stable English domain values rather than in the
 * reader's language, so the translation happens here, at the edge, and the
 * numbers those values sit beside are never touched.
 */
export function domainMessageKey(namespace: string, value: string | undefined | null): MessageKey | null {
  if (!value) return null;
  const key = `${namespace}.${value}`;
  return key in MESSAGES ? (key as MessageKey) : null;
}

export function statusMessageKey(status: string | undefined | null): MessageKey | null {
  if (!status) return null;
  const key = `status.${status}`;
  return key in MESSAGES ? (key as MessageKey) : null;
}

/**
 * One phrase in one language, with `{placeholders}` filled in.
 *
 * An unknown key returns the key itself rather than throwing: a missing
 * translation should look wrong on the page, not take the page down.
 */
export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const entry = MESSAGES[key] as Record<Locale, string> | undefined;
  if (!entry) return key;
  const text = entry[locale] ?? entry.id;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}
