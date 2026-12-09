import base64, json, os, re
from datetime import datetime

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, "sources") if os.path.isdir(os.path.join(BASE, "sources")) else r"C:\Users\Yan\Downloads\M"
LOGO = os.path.join(BASE, "assets", "logo.png") if os.path.isfile(os.path.join(BASE, "assets", "logo.png")) else r"C:\Users\Yan\Downloads\Logo.6a9e230f (1).png"

META = {
"Day 1 - Kejasamargaan.txt": dict(
  id="d1-1", day=1, number=None, title="Day 1 - Kejasamargaan",
  speaker="STO Group (Pak Yusuf); Sharing Dirut (Pak Rivan); CCO; Ricky Ricardo (CPP)",
  role="Onboarding & Transformasi", date=None, category="Strategi & Transformasi",
  objectives=["Memahami peran STO dan arah transformasi Jasa Marga.",
              "Mengenali core value MOVE dan standarisasi proses bisnis.",
              "Memahami portofolio, visi, dan roadmap perusahaan."],
  takeaways=["Transformasi JM dijalankan melalui STO di bawah Dirut, mencakup proses bisnis dan budaya.",
             "MOVE = Modern, Optimis, Valuable, Excellence; setiap nilai punya perilaku Do dan Don't.",
             "Infrastruktur bergeser ke infraculture: layanan dan pengalaman menjadi bagian dari nilai.",
             "Portofolio 36 ruas / 1.736 km, 13 mature; tantangan utama adalah mengelola asimetri perilaku pengguna."],
  related=["d2-1","d2-5","d4-3"]),
"Sesi 1 Day 2 - Concession Business Planning (Pak Fahmi).txt": dict(
  id="d2-1", day=2, number=1, title="Sesi 1 Day 2 - Concession Business Planning (Pak Fahmi)",
  speaker="Pak Fahmi", role="Concession Business Planning", date=None, category="Bisnis & Portofolio",
  objectives=["Memahami arah bisnis konsesi Jasa Marga, termasuk fokus brownfield.",
              "Memahami kompensasi tarif, portofolio konsesi, dan siklus bisnis jalan tol.",
              "Mengenali indikator penilaian akuisisi saham."],
  takeaways=["JM fokus mengambil alih jalan tol eksisting (brownfield) karena greenfield semakin sulit feasible secara bisnis.",
             "Kenaikan tarif setiap dua tahun harus memenuhi SPM; kompensasi dapat diajukan bila ada kebijakan pemerintah.",
             "Indikator akuisisi: EBITDA margin > 50%, ICR > 1x, Net Debt/EBITDA < 15x."],
  overview="Sesi ini menjelaskan arah bisnis konsesi Jasa Marga: fokus mengambil alih jalan tol eksisting (brownfield) sesuai amanah dari Danantara, kompensasi tarif, portofolio konsesi, siklus bisnis jalan tol, dan indikator penilaian akuisisi saham.",
  related=["d2-2","d2-3","d4-5"]),
"Sesi 2 Day 2 - Trans Jawa Toll (JTT) (Pak Deri).txt": dict(
  id="d2-2", day=2, number=2, title="Sesi 2 Day 2 - Trans Jawa Toll (JTT) (Pak Deri)",
  speaker="Pak Deri", role="Trans Jawa Toll", date=None, category="Bisnis & Portofolio",
  objectives=["Mengenali profil dan kepemilikan ruas tol JTT.",
              "Memahami penguatan portofolio, service provider, dan spin off.",
              "Memahami fokus JTT pada ruas yang sudah beroperasi."],
  takeaways=["JTT mengelola empat kelompok ruas: Jakarta–Cikampek, Palimanan–Kanci, Semarang A/B/C, Surabaya–Gempol.",
             "Penguatan portofolio 2024 melalui buyback RDPT MIET dan KIK DINFRA serta akuisisi PT LMJ dan PT TOL.",
             "Operasional didukung JMTO, JMTM, dan JMRB dengan SLA sebagai dasar standar layanan.",
             "Fokus JTT adalah ruas operasional, bukan ruas konstruksi seperti Probolinggo–Banyuwangi."],
  overview="JTT mengelola empat kelompok ruas tol: Jakarta–Cikampek, Palimanan–Kanci, Semarang A/B/C, dan Surabaya–Gempol. Sesi ini membahas profil dan kepemilikan ruas, penguatan portofolio, service provider, spin off, serta fokus JTT pada ruas yang sudah beroperasi.",
  related=["d2-1","d2-4","d3-6"]),
"Sesi 3 Day 2 Tollroad Project Development (TPD).txt": dict(
  id="d2-3", day=2, number=3, title="Sesi 3 Day 2 - Tollroad Project Development (TPD)",
  speaker="Tim TPD", role="Tollroad Project Development", date=None, category="Pengembangan Proyek",
  objectives=["Memahami fokus bisnis pengembangan jalan tol baru (greenfield).",
              "Memahami skema KPBU, BUJT, dan cara memperoleh hak pengusahaan.",
              "Mengenali pre-FS, FS, AMDAL, ROW, dan tahapan pengadaan lahan."],
  takeaways=["TPD fokus greenfield dan punya market share terbesar dalam pengembangan proyek jalan tol.",
             "Hak pengusahaan dapat diperoleh melalui tender, solicited, unsolicited, atau akuisisi korporasi.",
             "Pre-FS menilai potensi awal; FS mengkaji hukum, teknis, ekonomi, lingkungan, risiko, dan jaminan pemerintah.",
             "Pengelolaan lingkungan mengikuti AMDAL (KA-ANDAL, ANDAL, RKL, RPL) dan laporan RKL-RPL setiap enam bulan."],
  overview="TPD mengembangkan jalan tol baru (greenfield) dan memiliki market share terbesar dalam pengembangan proyek jalan tol. Sesi ini membahas skema KPBU dan BUJT, cara memperoleh hak pengusahaan, pre-FS dan FS, AMDAL, serta pengadaan dan pembebasan lahan.",
  related=["d2-1","d2-2","d4-2"]),
"Sesi 4 Day 2 - Jasa Marga Related Business (JMRB) (Mba Ria Allo).txt": dict(
  id="d2-4", day=2, number=4, title="Sesi 4 Day 2 - Jasa Marga Related Business (JMRB) (Mba Ria Allo)",
  speaker="Mba Ria Allo", role="JMRB (Dirut: Nitta Renova)", date=None, category="Pelanggan & Komersial",
  objectives=["Memahami peran JMRB sebagai penggerak pendapatan non-tol.",
              "Mengenali tiga poros bisnis dan klasifikasi rest area.",
              "Memahami transformasi rest area dari transit menjadi destination."],
  takeaways=["JMRB 99,94% milik JM, aset ±Rp2,4 triliun, mengelola 26 rest area (25 penuh, 1 kerja sama).",
             "Tiga poros: rest area, pengembangan area, serta iklan/utilitas/lainnya.",
             "TIP tipe A punya SPBU; tipe B tanpa SPBU; tipe C fasilitas terbatas/sementara.",
             "Lebih dari 30% lahan dialokasikan untuk UMKM; operasional dipantau Smart Monitoring 24/7."],
  overview="JMRB menjadi penggerak pendapatan non-tol di Jasa Marga Group: 99,94% sahamnya dimiliki Jasa Marga, asetnya sekitar Rp2,4 triliun, dan mengelola 26 rest area. Sesi ini membahas tiga poros bisnis, klasifikasi rest area, dukungan UMKM, dan transformasi rest area dari transit menjadi destination.",
  related=["d2-5","d4-4","d3-6"]),
"Sesi 5 Day 2 - Non-Concession Business Management and Investment Group (NCB) (Syafira).txt": dict(
  id="d2-5", day=2, number=5, title="Sesi 5 Day 2 - Non-Concession Business Management and Investment Group (NCB) (Syafira)",
  speaker="Syafira", role="NCB", date=None, category="Bisnis & Portofolio",
  objectives=["Memahami peran NCB dalam bisnis non-konsesi dan investasi.",
              "Mengenali ekosistem asset owner, asset manager, dan service provider.",
              "Memahami ekosistem digital JMTO dan lingkup JMTM."],
  takeaways=["NCB mengendalikan lini bisnis prospektif, pengoperasian, dan preservasi; membina JMTM dan JMTO.",
             "Ekosistem: JM sebagai asset owner, regional/BUJT/anak usaha sebagai asset manager, JMTO/JMTM sebagai service provider.",
             "Layanan digital JMTO: JMTC, Call Center 14080, Travoy, resi digital, dan derek online.",
             "Streamlining menyederhanakan struktur/proses; entitas tercatat AJP dan JRB (perlu konfirmasi nama resmi)."],
  overview="NCB berfokus pada pengelolaan bisnis non-konsesi dan investasi di Jasa Marga Group, serta membina service provider, khususnya PT JMTM dan PT JMTO. Sesi ini membahas ekosistem asset owner, asset manager, dan service provider, ekosistem digital JMTO, lingkup JMTM, dan streamlining.",
  related=["d2-4","d2-2","d3-5"]),
"Sesi 6 Day 2 - IT Group (Dept Head Bu Ayu).txt": dict(
  id="d2-6", day=2, number=6, title="Sesi 6 Day 2 - IT Group (Dept Head: Bu Ayu)",
  speaker="Bu Ayu", role="Dept Head IT Group", date=None, category="Teknologi & Digital",
  objectives=["Memahami lima departemen IT Group dan perannya.",
              "Memahami alur RJPP → RSTI → RKAP TI.",
              "Mengenali metode Waterfall/Agile dan layanan Help Desk."],
  takeaways=["IT Planning menurunkan RSTI dari RJPP, lalu menerjemahkannya menjadi RKAP TI.",
             "IT Development memakai Waterfall dan Agile sesuai kebutuhan proyek.",
             "IT Support menangani Service Desk, SLA, keamanan, backup, dan DRC.",
             "IT Control & Compliance menjaga tata kelola, risiko, akses, audit, dan data."],
  overview="Sesi ini membahas lima departemen IT Group dan perannya, alur perencanaan RJPP → RSTI → RKAP TI, metode pengembangan Waterfall dan Agile, serta layanan Help Desk.",
  related=["d3-5","d4-4","d3-2"]),
"Sesi 1 Day 3 - Jasa Marga Learning Institute (JMLI).txt": dict(
  id="d3-1", day=3, number=1, title="Sesi 1 Day 3 - Jasa Marga Learning Institute (JMLI)",
  speaker="Bu Safitri dan Bu Vika", role="Learning Experience Department Head", date=None, category="People & Learning",
  objectives=["Memahami ruang lingkup JMLI Group.",
              "Mengenali program L&D, Learning Academy, dan LNA.",
              "Memahami job grade, kurikulum berbasis kompetensi, dan beasiswa."],
  takeaways=["JMLI mengelola learning, beasiswa, asesmen, rekrutmen, Jet Roadster, JM Click, dan magang.",
             "Program L&D: Primary, Booster, Improvement.",
             "LNA dilakukan di level corporate, unit, dan individual.",
             "Lima Learning Academy: Project, Leadership, Business Support, Technological Innovation, Operational Services."],
  overview="JMLI menangani pengembangan SDM Jasa Marga, mulai dari peningkatan kompetensi dan jalur karier sampai pemenuhan kebutuhan SDM perusahaan. Sesi ini membahas program L&D, Learning Academy, LNA, job grade, kurikulum berbasis kompetensi, dan beasiswa.",
  related=["d5-1","d5-2","d4-3"]),
"Sesi 2 Day 3 - Direktorat Operasi (Pak Yoga Tri Anggora).txt": dict(
  id="d3-2", day=3, number=2, title="Sesi 2 Day 3 - Direktorat Operasi (Pak Yoga Tri Anggora)",
  speaker="Yoga Tri Anggora", role="Direktur Operasi", date=None, category="Operasional & Preservasi",
  objectives=["Memahami fungsi dan tugas Direktorat Operasi.",
              "Memahami mekanisme lelang konsesi dan ruang lingkup layanan.",
              "Mengenali teknologi operasional, transaksi, dan keselamatan."],
  takeaways=["Direktorat Operasi menangani pelayanan, data/pemodelan lalu lintas, dan teknologi operasional.",
             "Masa konsesi ±40 tahun; tarif disesuaikan setiap dua tahun dengan tetap memenuhi SPM.",
             "Empat segmen pengguna: peak traveler, daily commuter, occasional user, leisure traveler.",
             "Teknologi kunci: JMTC, ITS/JID, DMS, DSC, WIM, iRAP, SLFF, MLFF, RFID, AVC, TROOPS."],
  overview="Direktorat Operasi memastikan operasional jalan tol berjalan baik: pelayanan kepada pengguna jalan, pengelolaan data dan pemodelan lalu lintas, serta teknologi operasional. Sesi ini juga membahas lelang konsesi, ruang lingkup layanan, transaksi, dan keselamatan.",
  related=["d3-4","d3-5","d4-4","d2-6"]),
"Sesi 3 Day 3 - Accounting & Tax Group (ATA).txt": dict(
  id="d3-3", day=3, number=3, title="Sesi 3 Day 3 - Accounting & Tax Group (ATA)",
  speaker="Tim ATA", role="Accounting & Tax Group", date=None, category="Keuangan & Pajak",
  objectives=["Memahami lingkup ATA dan jenis transaksi pembayaran.",
              "Memahami alur transaksi, verifikasi, dan pengelolaan kas.",
              "Mengenali jenis pajak dan akuntansi fase konsesi."],
  takeaways=["ATA mencakup transaksi keuangan, cash flow, accounting, dan tax.",
             "Tiga jenis transaksi: pembayaran, uang muka, reimbursement.",
             "Tujuh jenis pajak: PPh 21/26, PPh 22, PPh 4(2), PPN, PBB, PPh 25, PPh 29.",
             "Akuntansi konsesi punya dua fase: konstruksi (pendapatan konstruksi) dan operasi (pendapatan tol)."],
  overview="ATA mengelola dan mengawasi aktivitas keuangan perusahaan: transaksi keuangan, cash flow, accounting, dan tax. Sesi ini membahas jenis transaksi pembayaran, alur verifikasi, pengelolaan kas, jenis pajak, dan akuntansi fase konsesi.",
  related=["d4-1","d4-5","d5-3"]),
"Sesi 4 Day 3 - Operation & Maintenance Management Group (OMM) (Pak I Ketut Adiputra Karang).txt": dict(
  id="d3-4", day=3, number=4, title="Sesi 4 Day 3 - Operation & Maintenance Management Group (OMM) (Pak I Ketut Adiputra Karang)",
  speaker="I Ketut Adiputra Karang", role="OMM", date=None, category="Operasional & Preservasi",
  objectives=["Memahami inisiatif strategis operasi dan preservasi 2025–2040.",
              "Mengenali struktur OMM, layanan, dan delapan aspek SPM.",
              "Memahami sistem transaksi, tantangan lalu lintas, dan teknologi preservasi."],
  takeaways=["Tiga horizon: optimize existing portfolio (2025–2029), expand offering (2030–2034), global infrastructure as a service (2035–2040).",
             "OMM punya Toll Collection, Traffic System, Maintenance, dan Traffic Data Modelling.",
             "SPM punya delapan aspek: kondisi jalan, kecepatan, aksesibilitas, keselamatan, mobilitas, unit pertolongan, lingkungan, rest area.",
             "OMM mengawasi; JMTM mengeksekusi pemeliharaan di lapangan."],
  overview="OMM mengawasi operasi dan pemeliharaan jalan tol, sedangkan JMTM mengeksekusi pemeliharaan di lapangan. Sesi ini membahas inisiatif strategis operasi dan preservasi 2025–2040, struktur dan layanan OMM, delapan aspek SPM, sistem transaksi, tantangan lalu lintas, dan teknologi preservasi.",
  related=["d3-2","d3-6","d5-3"]),
"Sesi 5 Day 3 - JMTO - Edukasi Command Center dan Travoy (Pak Sendi).txt": dict(
  id="d3-5", day=3, number=5, title="Sesi 5 Day 3 - JMTO - Edukasi Command Center dan Travoy (Pak Sendi)",
  speaker="Pak Sendi", role="JMTO", date=None, category="Operasional & Preservasi",
  objectives=["Memahami peran JMTO dan JMTC dalam operasional.",
              "Mengenali delapan kemampuan AI CCTV.",
              "Memahami ATIS, integrasi data, Travoy, dan One Call Center 133."],
  takeaways=["JMTC dijuluki The Eye of Tollroad: pusat informasi dan pengendalian lalu lintas terintegrasi.",
             "AI CCTV mendeteksi insiden, kemacetan, motor, volume, plat nomor, parkir liar, orang, dan lubang.",
             "Alur data: CCTV/Radar/ITA/GPS → JMTC → Travoy.",
             "One Call Center 133 menerapkan service excellent, percakapan terekam, akurasi informasi, dan omnichannel."],
  overview="JMTO mendukung operasional jalan tol dengan teknologi untuk memantau lalu lintas, mengelola informasi, dan mendukung koordinasi penanganan kondisi di lapangan. Sesi ini membahas JMTC, delapan kemampuan AI CCTV, ATIS, integrasi data, Travoy, dan One Call Center 133.",
  related=["d3-2","d2-6","d4-4","d1-1"]),
"Sesi 6 Day 3 - JMTM (Jasa Marga Tollroad Maintenance) (Cindo Riswina).txt": dict(
  id="d3-6", day=3, number=6, title="Sesi 6 Day 3 - JMTM (Jasa Marga Tollroad Maintenance) (Cindo Riswina)",
  speaker="Cindo Riswina", role="JMTM", date=None, category="Operasional & Preservasi",
  objectives=["Memahami peran dan cakupan JMTM.",
              "Mengenali layanan, SPM, dan tantangan preservasi.",
              "Memahami proses asset management dan teknologi preservasi."],
  takeaways=["JMTM mengelola preservasi ±1.285 km atau ±42% jalan tol JM di Sumatra, Sulawesi, Kalimantan, Jawa, dan Bali.",
             "SPM mencakup kondisi jalan (zero pothole, kekesatan >0,33 mm—perlu konfirmasi satuan), kelancaran, kenyamanan, keselamatan.",
             "Tantangan: ODOL, iklim, window time, usia aset, keterbatasan sumber daya.",
             "Teknologi: iRAP, EWS, Smart PJU, Travoy Patch, ICARO, Bridge Inspection Truck."],
  overview="JMTM mengelola preservasi dan pemeliharaan jalan tol agar aset tetap laik fungsi, aman, nyaman, dan memenuhi SPM, dengan cakupan ±1.285 km atau ±42% jalan tol Jasa Marga. Sesi ini membahas layanan, SPM, tantangan preservasi, asset management, dan teknologi preservasi.",
  related=["d3-4","d2-2","d2-5","d4-2"]),
"Sesi 1 Day 4 - Direktur Keuangan dan Manajemen Risiko (Pak Sigit Prastowo).txt": dict(
  id="d4-1", day=4, number=1, title="Sesi 1 Day 4 - Direktur Keuangan dan Manajemen Risiko (Pak Sigit Prastowo)",
  speaker="Sigit Prastowo", role="Direktur Keuangan dan Manajemen Risiko", date=None, category="Keuangan & Pajak",
  objectives=["Memahami perjalanan karier dan tantangan lintas perusahaan.",
              "Memahami tiga pesan untuk Roadster 2026.",
              "Memahami pergeseran paradigma manajemen risiko."],
  takeaways=["Karier dimulai di BNI 1997–2015, lalu DKI, BNI, Mandiri, SIG, dan JM.",
             "Tiga pesan: terus belajar dan bekerja sama, think like an owner, jaga integritas dan ikuti proses.",
             "Risiko kini bagian dari strategi untuk value creation, bukan sekadar penghambat.",
             "Manajemen risiko membantu menemukan peluang dan meningkatkan nilai bisnis."],
  overview="Sesi ini memuat perjalanan karier Direktur Keuangan dan Manajemen Risiko, Pak Sigit Prastowo, tantangan di setiap perusahaan tempatnya bekerja, tiga pesan untuk Roadster 2026, dan pergeseran paradigma manajemen risiko.",
  related=["d3-3","d4-5","d4-2"]),
"Sesi 2 Day 4 - Risk, Quality, Health, Safety and Environment (RQHSE) (Dwi Lusyana).txt": dict(
  id="d4-2", day=4, number=2, title="Sesi 2 Day 4 - Risk, Quality, Health, Safety and Environment (RQHSE) (Dwi Lusyana)",
  speaker="Dwi Lusyana", role="Group Head RQHSE", date=None, category="Risiko & Kepatuhan",
  objectives=["Memahami struktur dan ruang lingkup RQHSE.",
              "Memahami proses manajemen risiko dan balancing risk.",
              "Mengenali ICOFR, disaster management, dan budaya SIAP."],
  takeaways=["RQHSE mencakup Risk Strategy & Business, Risk Planning & Reporting, QHSE Management, dan ICOFR.",
             "Risiko = uncertainty that matters; dikelola melalui enam pertanyaan berulang.",
             "Risk appetite, tolerance, dan capacity harus selaras; risiko milik semua level.",
             "Budaya sadar risiko butuh tone at the top, keputusan berbasis risiko, pencegahan dini, dan komunikasi terbuka."],
  overview="RQHSE terdiri atas empat departemen: Risk Strategy and Business, Risk Planning and Reporting, QHSE Management, dan ICOFR. Sesi ini membahas proses manajemen risiko, balancing risk, ICOFR, disaster management, dan budaya SIAP.",
  related=["d4-1","d5-4","d3-6"]),
"Sesi 3 Day 4 - Human Capital dan The 7 Habits of Highly Effective People (Pak Riksa Prakoso).txt": dict(
  id="d4-3", day=4, number=3, title="Sesi 3 Day 4 - Human Capital dan The 7 Habits of Highly Effective People (Pak Riksa Prakoso)",
  speaker="Riksa Prakoso (perlu konfirmasi)", role="Direktur SDM dan Transformasi (perlu konfirmasi)", date="4 Desember 2026", category="People & Learning",
  objectives=["Memahami peran Human Capital dan pengembangan talenta di JM.",
              "Memahami tujuh kebiasaan efektif dan penerapannya.",
              "Menghubungkan budaya perusahaan dengan perilaku sehari-hari."],
  takeaways=["Human Capital menjadi enabler transformasi, bukan hanya fungsi administratif.",
             "Tujuh kebiasaan dibagi Private Victory, Public Victory, dan Renewal.",
             "Proaktif berarti memilih respons dan fokus pada circle of influence.",
             "Budaya berhasil bila terlihat dalam perilaku, kerja sama, konsistensi kinerja, dan hasil organisasi."],
  overview="Sesi ini membahas peran Direktorat Human Capital, kesempatan karier dan pengembangan talenta di JM, transformasi budaya, serta tujuh kebiasaan efektif (The 7 Habits) dan penerapannya di program MT.",
  related=["d5-1","d3-1","d5-2"]),
"Sesi 4 Day 4 - Customer Experience Management Group (Pak Ari).txt": dict(
  id="d4-4", day=4, number=4, title="Sesi 4 Day 4 - Customer Experience Management Group (Pak Ari)",
  speaker="Pak Ari", role="Customer Experience Management Group", date=None, category="Pelanggan & Komersial",
  objectives=["Memahami tiga fungsi Customer Experience Management Group.",
              "Memahami EX→CX→BX→MX→TX dan Total Excellence.",
              "Mengenali customer journey, CX100, inovasi, dan commercial management."],
  takeaways=["Tiga fungsi: customer experience, innovation management, commercial marketing.",
             "Transformasi pengalaman: EX → CX → BX → MX → TX dengan prinsip Melayani Sepenuh Hati.",
             "Customer journey 10 tahap, dari pre-journey sampai post-journey.",
             "CX100 diukur melalui Ease, Emotion, Effectiveness."],
  overview="Customer Experience Management Group memiliki tiga fungsi: pengelolaan pengalaman pengguna jalan tol, pengelolaan inovasi, dan marketing komersial. Sesi ini juga membahas transformasi EX → CX → BX → MX → TX, customer journey, dan CX100.",
  related=["d3-2","d2-4","d4-5","d3-5"]),
"Sesi 5 Day 4 - Corporate Finance and Investor Relations Group (CFI) (Mba Hanif).txt": dict(
  id="d4-5", day=4, number=5, title="Sesi 5 Day 4 - Corporate Finance and Investor Relations Group (CFI) (Mba Hanif)",
  speaker="Mba Hanif", role="Corporate Finance and Investor Relations", date=None, category="Keuangan & Pajak",
  objectives=["Memahami tiga lini bisnis dan proyek jalan tol.",
              "Memahami sumber pendanaan dan peran CFI.",
              "Mengenali instrumen pendanaan dan faktor keberhasilan."],
  takeaways=["Tiga lini bisnis: konsesi, operasi, dan prospektif.",
             "Lima proyek prioritas total 321,12 km dengan nilai Rp95,994 T.",
             "Pendanaan: perbankan Rp89,382 T dan pasar modal Rp5,378 T; total Rp94,760 T.",
             "Instrumen korporasi: obligasi, sukuk, MTN; proyek: obligasi proyek/MTN dan KIK-EBA."],
  overview="JSMR memiliki tiga lini bisnis: konsesi jalan tol, operasi, dan prospektif. Sesi ini membahas proyek jalan tol prioritas, sumber dan instrumen pendanaan, serta peran CFI.",
  related=["d3-3","d4-1","d2-1"]),
"Sesi 1 Day 5 - Human Capital Development (HCD) (Bu April).txt": dict(
  id="d5-1", day=5, number=1, title="Sesi 1 Day 5 - Human Capital Development (HCD) (Bu April)",
  speaker="Bu April", role="Human Capital Development", date=None, category="People & Learning",
  objectives=["Memahami HC ecosystem dan aspirasi pemangku kepentingan.",
              "Mengenali tantangan HC dan peran strategis JM.",
              "Memahami tujuh komponen HC Management System."],
  takeaways=["Empat strategic objectives: layanan aman berstandar global, keunggulan operasional/komersial, disiplin finansial, pertumbuhan berkelanjutan.",
             "Tiga peran strategis: asset owner, asset manager, service provider.",
             "Empat tantangan HC: agility, future-ready capabilities, talent readiness, performance & culture.",
             "Tujuh sistem HC: arsitektur & EVP, talent, performance, reward, environment, learning, information system."],
  overview="Sesi ini membahas ekosistem Human Capital (HC) di Jasa Marga, aspirasi pemangku kepentingan, tantangan HC, tiga peran strategis JM (asset owner, asset manager, service provider), dan tujuh komponen HC Management System.",
  related=["d5-2","d4-3","d3-1"]),
"Sesi 2 Day 5 - Human Capital Services (HCS) (Bu Windharti).txt": dict(
  id="d5-2", day=5, number=2, title="Sesi 2 Day 5 - Human Capital Services (HCS) (Bu Windharti)",
  speaker="Bu Windharti", role="Human Capital Services", date=None, category="People & Learning",
  objectives=["Memahami komponen penghasilan dan payroll.",
              "Memahami THR, tunjangan pajak, dan benefit.",
              "Mengenali komunitas, penghargaan masa kerja, cuti, dan layanan psikolog."],
  takeaways=["Penghasilan = P1 gaji pokok + P2 tunjangan posisi + P3 insentif kinerja.",
             "Payroll maksimal akhir bulan (normal tanggal 25); penyesuaian gaji 1 April.",
             "THR 2x gaji setelah masa kerja minimal 1 tahun; di bawah 1 tahun proporsional.",
             "Benefit mencakup financial, health & welfare, facilities, engagement; ada komunitas E-Sports dan layanan Rosalia."],
  overview="Sesi ini membahas fasilitas, benefit, kompensasi, dan kesejahteraan karyawan JM, khususnya hak dan fasilitas setelah berstatus Karyawan Tetap (Kartap). Human Capital Services mengelola layanan kepegawaian, administrasi kompensasi, benefit, dan fasilitas penunjang kesejahteraan.",
  related=["d5-1","d4-3","d5-4"]),
"Sesi 3 Day 5 - Procurement & Fixed Asset Group (PFA).txt": dict(
  id="d5-3", day=5, number=3, title="Sesi 3 Day 5 - Procurement & Fixed Asset Group (PFA)",
  speaker="Tim PFA", role="Procurement & Fixed Asset Group", date=None, category="Pengadaan & Aset",
  objectives=["Memahami peran PFA dan hubungan dengan unit kerja.",
              "Memahami regulasi, E2E procurement, dan Value for Money.",
              "Mengenali e-procurement, DRJM, RUP, dan metode pengadaan."],
  takeaways=["PFA mengelola pengadaan, pemilihan penyedia, data vendor, aset, sarana prasarana, logistik, dan arsip.",
             "Regulasi: PER-2/MBU/03/2023 (eksternal) dan SK 110/KPTS/2023 (internal).",
             "E2E: identifikasi → perencanaan → persiapan → pemilihan → kontrak → serah terima & pembayaran.",
             "VfM menyeimbangkan biaya, kualitas, manfaat, dan risiko—bukan sekadar harga termurah."],
  overview="Sesi ini membahas peran PFA dalam pengadaan barang dan jasa serta pengelolaan aset JM: dari identifikasi kebutuhan sampai serah terima, regulasi, e-procurement, DRJM, dan metode pemilihan penyedia.",
  related=["d3-3","d3-4","d4-2"]),
"Sesi 4 Day 5 - Legal and Compliance Group.txt": dict(
  id="d5-4", day=5, number=4, title="Sesi 4 Day 5 - Legal and Compliance Group",
  speaker="Ivan Mawara (Group Head)", role="Legal and Compliance Group", date="7 Desember 2026", category="Risiko & Kepatuhan",
  objectives=["Memahami struktur dan proses bisnis Legal and Compliance.",
              "Mengenali tugas Litigation, Corporate Legal, Regulation, dan Governance & Compliance.",
              "Memahami kebijakan anti fraud, 5 NO's, gratifikasi, dan WBS."],
  takeaways=["Empat departemen: Litigation, Corporate Legal, Regulation, Governance & Compliance.",
             "Regulasi jalan tol berkembang dari operator tunggal (1978–1987) ke operator murni (2004–sekarang).",
             "Enam bentuk fraud: korupsi, penipuan/manipulasi, kecurangan laporan, penyalahgunaan aset, pembocoran rahasia, perbuatan setara.",
             "5 NO's + pelaporan gratifikasi maksimal 30 hari kerja melalui WBS/formulir."],
  overview="Legal and Compliance Group terdiri atas empat departemen: Litigation, Corporate Legal, Regulation, dan Governance & Compliance. Sesi ini membahas proses bisnis, sejarah regulasi jalan tol, kebijakan anti fraud, prinsip 5 NO's, gratifikasi, dan WBS.",
  related=["d4-2","d5-3","d4-1"]),
"Pelatihan Microsoft Office Intermediate.txt": dict(
  id="d6-1", day=6, number=1, title="Pelatihan Microsoft Office Intermediate",
  speaker="GAPC Consulting Company", role="AI, Data Analytics & Digital Technology Training Series", date="10–11 Desember 2026", category="Microsoft Office",
  objectives=["Memahami pengelolaan, pembersihan, dan analisis data di Excel tingkat intermediate.",
              "Menguasai fungsi logika, Lookup, Pivot Table, forecasting, dan dashboard interaktif.",
              "Menyusun dokumen profesional di Word serta mengelola kolaborasi digital."],
  takeaways=["Program dua hari: Excel Intermediate (Day 1) dan Word Intermediate (Day 2).",
             "Excel mencakup Data Cleaning, Logical Functions, Lookup/INDEX MATCH, Pivot Table, Forecasting, dan Interactive Dashboard.",
             "Word mencakup formatting, dokumen profesional, daftar/tabel, Mail Merge, Track Changes, OneDrive, dan SharePoint.",
             "Peserta adalah calon karyawan JM melalui Jet Roadster Learning Journey."],
  overview="Program AI, Data Analytics & Digital Technology Training Series dari GAPC Consulting Company untuk calon karyawan PT Jasa Marga (Persero) Tbk melalui Jet Roadster Learning Journey. Day 1 (Kamis, 10 Desember 2026) membahas Excel Intermediate dan Day 2 (Jumat, 11 Desember 2026) membahas Word Intermediate.",
  related=["d3-1","d2-6"]),
}

# JET Roadster visual module: only B-G deepening sections are attached to the
# matching sessions, so the original session notes are not duplicated.
MODUL_FILE = "Modul Kejasamargaan JET Roadster 2026.txt"
MODUL_SECTION_LABELS = {
  "B": "Penjelasan tambahan per topik",
  "C": "Studi kasus pembelajaran (ilustrasi)",
  "D": "Latihan pemahaman dan jawaban",
  "E": "Visualisasi dan langkah kerja",
  "F": "Panduan praktik dan latihan tambahan",
  "G": "Laboratorium visual",
}
# Chapter -> (existing session, extra topic title). Only the deepening sections
# B-G are added so the original session notes are not duplicated.
MODUL_MAP = {
  "01": ("d1-4", "Pendalaman Modul JET 2026 — gambaran umum & arah bisnis"),
  "02": ("d1-3", "Pendalaman Modul JET 2026 — Corporate Communication, ESG & TJSL"),
  "03": ("d1-1", "Pendalaman Modul JET 2026 — STO"),
  "04": ("d2-1", "Pendalaman Modul JET 2026 — bisnis konsesi"),
  "05": ("d2-2", "Pendalaman Modul JET 2026 — JTT"),
  "06": ("d2-3", "Pendalaman Modul JET 2026 — TPD"),
  "07": ("d2-4", "Pendalaman Modul JET 2026 — JMRB"),
  "08": ("d2-5", "Pendalaman Modul JET 2026 — NCB"),
  "09": ("d2-6", "Pendalaman Modul JET 2026 — IT"),
  "10": ("d3-1", "Pendalaman Modul JET 2026 — JMLI"),
  "11": ("d3-2", "Pendalaman Modul JET 2026 — Direktorat Operasi"),
  "12": ("d3-3", "Pendalaman Modul JET 2026 — ATA"),
  "13": ("d3-4", "Pendalaman Modul JET 2026 — OMM"),
  "14": ("d3-5", "Pendalaman Modul JET 2026 — JMTO"),
  "15": ("d3-6", "Pendalaman Modul JET 2026 — JMTM"),
  "16": ("d4-1", "Pendalaman Modul JET 2026 — karier & kepemimpinan"),
  "17": ("d4-2", "Pendalaman Modul JET 2026 — RQHSE"),
  "18": ("d4-3", "Pendalaman Modul JET 2026 — Human Capital & budaya kerja"),
  "19": ("d4-4", "Pendalaman Modul JET 2026 — Customer Experience"),
  "20": ("d4-5", "Pendalaman Modul JET 2026 — Corporate Finance"),
  "21": ("d5-1", "Pendalaman Modul JET 2026 — Human Capital System"),
  "22": ("d5-2", "Pendalaman Modul JET 2026 — Human Capital Services"),
  "23": ("d5-3", "Pendalaman Modul JET 2026 — PFA"),
  "24": ("d5-4", "Pendalaman Modul JET 2026 — Legal & Compliance"),
  "25": ("d3-1", "Beasiswa & Learning Development — pendalaman Modul JET 2026"),
  "26": ("d1-4", "Sintesis lintas fungsi dan glosarium — Modul JET 2026"),
}

# Numeric charts recreated from the module's Lab Visual pages. The PDF stores
# them as vector drawings; these blocks let the web render them responsively.
MODUL_CHARTS = {
  "02": [{
    "kind": "bar", "type": "chart",
    "title": "Simulasi SROI: menghindari klaim manfaat berlebihan",
    "unit": "Rp juta",
    "labels": ["Manfaat awal", "Tanpa program", "Kontribusi mitra", "Manfaat bersih", "Investasi"],
    "values": [160, 30, 20, 110, 100],
    "colors": ["#0f766e", "#d97706", "#ca8a04", "#2f6f4e", "#2f5f9e"],
    "note": "Nilai dalam juta rupiah; seluruh angka adalah contoh pembelajaran, bukan realisasi TJSL.",
  }],
  "04": [{
    "kind": "line", "type": "chart",
    "title": "Indeks pendapatan relatif pada beberapa respons volume",
    "unit": "Indeks pendapatan",
    "labels": ["0%", "+5%", "+10%", "+11,11%", "+20%"],
    "values": [90, 94.5, 99, 100, 108],
    "note": "Skenario ilustratif. Tarif awal dan volume awal masing-masing diberi indeks 100. Tarif baru 90% dari awal.",
  }],
  "06": [{
    "kind": "bar", "type": "chart",
    "title": "Perbandingan planned value, earned value dan actual cost",
    "unit": "Rp miliar",
    "labels": ["PV", "EV", "AC"],
    "values": [50, 40, 45],
    "colors": ["#2f5f9e", "#0f766e", "#d97706"],
    "note": "Contoh hipotetis, nilai dalam miliar rupiah. Bukan data proyek jalan tol tertentu.",
  }],
  "10": [{
    "kind": "donut", "type": "chart",
    "title": "Komposisi konsep pembelajaran, bukan kuota jam resmi",
    "unit": "70:20:10",
    "labels": ["Pengalaman kerja", "Mentoring & interaksi", "Kelas & belajar formal"],
    "values": [70, 20, 10],
    "colors": ["#0f766e", "#2f5f9e", "#d97706"],
    "center": "70:20:10",
    "note": "70:20:10 adalah kerangka pembelajaran yang disebut dalam catatan JMLI; ilustrasi visual hanya untuk membantu mengingat konsep.",
  }],
  "13": [{
    "kind": "grouped-bar", "type": "chart",
    "title": "Proyeksi dibanding realisasi menurut segmen",
    "unit": "Ribu kendaraan/hari",
    "groups": [
      {"label": "Segmen A", "values": [80, 72]},
      {"label": "Segmen B", "values": [20, 24]},
    ],
    "series": ["Forecast", "Aktual"],
    "colors": ["#2f5f9e", "#0f766e"],
    "note": "Angka contoh dalam ribu kendaraan per hari; tidak menggambarkan ruas tertentu.",
  }],
  "17": [{
    "kind": "heatmap", "type": "chart",
    "title": "Peta risiko ilustratif 5 × 5",
    "unit": "Likelihood × Dampak",
    "xLabels": ["1", "2", "3", "4", "5"],
    "yLabels": ["5", "4", "3", "2", "1"],
    "rows": [
      [5, 10, 15, 20, 25],
      [4, 8, 12, 16, 20],
      [3, 6, 9, 12, 15],
      [2, 4, 6, 8, 10],
      [1, 2, 3, 4, 5],
    ],
    "markers": [
      {"label": "Sebelum kontrol", "x": 5, "y": 4, "value": 20},
      {"label": "Sesudah kontrol", "x": 5, "y": 2, "value": 10},
    ],
    "xLabel": "Dampak →",
    "yLabel": "Likelihood",
    "note": "Warna dan batas kategori bukan risk appetite atau metodologi resmi Jasa Marga. Skor merupakan contoh ordinal likelihood × impact.",
  }],
  "20": [{
    "kind": "bar", "type": "chart",
    "title": "DSCR pada skenario dasar dan penurunan CFADS",
    "unit": "DSCR (kali)",
    "labels": ["Dasar", "-10%", "-20%", "-30%"],
    "values": [1.24, 1.11, 0.99, 0.87],
    "colors": ["#0f766e", "#2f6f4e", "#d97706", "#b45309"],
    "note": "Contoh keuangan hipotetis, bukan covenant atau proyeksi resmi.",
  }],
  "23": [{
    "kind": "bar", "type": "chart",
    "title": "Tiga dokumen yang harus saling terhubung",
    "unit": "Rp juta",
    "labels": ["PO / kontrak", "BAST / penerimaan", "Invoice"],
    "values": [500, 200, 250],
    "colors": ["#2f5f9e", "#0f766e", "#d97706"],
    "note": "Contoh kontrol generik. Pada ilustrasi, selisih Rp50 juta antara invoice dan bukti penerimaan perlu klarifikasi.",
  }],
}

# Day 1 is one raw file with several speakers; split it into sessions.
DAY1 = [
 dict(meta=dict(
   id="d1-1", day=1, number=1, title="Sesi 1 Day 1 - STO Group (Pak Yusuf)",
   speaker="Pak Yusuf", role="Strategic Transformation Office (STO)", date=None, category="Strategi & Transformasi",
   overview="STO Group memimpin, merencanakan, dan mengimplementasikan transformasi Jasa Marga di bawah Direktur Utama. Sesi ini membahas core value MOVE, standarisasi proses bisnis, dan tiga arah bisnis perusahaan.",
   objectives=["Memahami peran STO di bawah Direktur Utama.",
               "Mengenali core value MOVE dan standarisasi proses bisnis.",
               "Memahami arah bisnis konsesi, pendukung, dan prospektif."],
   takeaways=["STO memimpin, merencanakan, dan mengimplementasikan transformasi JM di level strategis.",
              "MOVE = Modern, Optimis, Valuable, Excellence; setiap nilai punya perilaku Do dan Don't.",
              "Standarisasi proses bisnis memakai daftar induk proses, BPMN, RCM, dan RASCI.",
              "Infrastruktur bergeser ke infraculture: layanan dan pengalaman menjadi bagian nilai."],
   related=["d1-2","d1-4","d2-1"]),
   headings=["Penjelasan oleh STO Group (Pak Yusuf)","Core Value JM (MOVE)","Standarisasi Proses Bisnis","Tiga arah bisnis Jasa Marga"],
   start="Penjelasan oleh STO Group (Pak Yusuf)", end="Sharing Session Dirut (Pak Rivan)"),
 dict(meta=dict(
   id="d1-2", day=1, number=2, title="Sesi 2 Day 1 - Sharing Session Dirut (Pak Rivan)",
   speaker="Pak Rivan", role="Direktur Utama", date=None, category="Strategi & Transformasi",
   overview="Direktur Utama memaparkan skala layanan Jasa Marga (hak konsesi 36 ruas dan 3,6 juta kendaraan per hari), tantangan perilaku pengguna jalan tol, dan arah transformasi menuju tol cerdas.",
   objectives=["Memahami portofolio dan tantangan utama JM.",
               "Mengenali empat lensa, ekosistem tol cerdas, dan visi ke depan.",
               "Memahami peran JMTC, TROOPS, dan empat janji layanan."],
   takeaways=["Hak konsesi mencakup 36 ruas (1.736 km); 13 sudah mature. Jalan tol dilalui 3,6 juta kendaraan per hari.",
             "Tantangan utama JM adalah mengelola asimetri perilaku pengguna jalan tol.",
             "Visi ke depan: customer centric, data driven, dan connected ecosystem.",
             "Perubahan paradigma berjalan dari awareness ke kapabilitas lalu implementasi, dan dari monitoring ke predicting."],
   related=["d1-1","d1-4","d3-2"]),
   headings=["Sharing Session Dirut (Pak Rivan)","Empat lensa","Smart Toll Road Ecosystem Concept","Visi JM ke depan","Transformasi melalui shifting paradigm","JMTC","TROOPS","Yang harus dijaga"],
   start="Sharing Session Dirut (Pak Rivan)", end="Peran CCO"),
 dict(meta=dict(
   id="d1-3", day=1, number=3, title="Sesi 3 Day 1 - Sustainability, Communication & Corporate Affairs (CCO)",
   speaker="CCO", role="Corporate Communication & Sustainability", date=None, category="Strategi & Transformasi",
   overview="CCO memaparkan empat fungsinya: ESG dan TJSL, corporate branding, corporate communication, serta corporate affairs dan protocol. Dibahas juga alur media relation dan mitigasi gesekan akibat pembukaan lahan jalan tol.",
   objectives=["Memahami peran ESG/TJSL, corporate branding, corporate communication, dan corporate affairs.",
               "Mengenali alur media relation.",
               "Memahami mitigasi gesekan sosial akibat pembukaan lahan."],
   takeaways=["CCO punya empat fungsi: ESG/TJSL, corporate branding, corporate communication, serta corporate affairs & protocol.",
             "Branding mengurus positioning dan diferensiasi; communication mengendalikan narasi dan menjaga kepercayaan.",
             "Alur media relation: planning → execution → amplifying → monitoring & evaluation.",
             "Gesekan sosial akibat pembukaan lahan jalan tol perlu dimitigasi."],
   related=["d1-1","d4-4","d1-4"]),
   headings=["Peran CCO: Sustainability, Communication, Continuity Development","Corporate Branding","Corporate Communication","Media Relation"],
   start="Peran CCO", end="Sharing Session Ricky Ricardo"),
 dict(meta=dict(
   id="d1-4", day=1, number=4, title="Sesi 4 Day 1 - Corporate Planning (CPP) (Ricky Ricardo)",
   speaker="Ricky Ricardo", role="Group Head Corporate Planning", date=None, category="Strategi & Transformasi",
   overview="Corporate Planning memaparkan bisnis, portofolio, dan arah masa depan Jasa Marga: sebaran jaringan, struktur portofolio, RJPP, roadmap tiga fase, dan tugas CPP.",
   objectives=["Memahami bisnis, portofolio, dan arah strategis JM.",
               "Mengenali struktur portofolio dan RJPP.",
               "Memahami roadmap dan peran Corporate Planning."],
   takeaways=["Jaringan JM membentang dari Medan, Balikpapan, Manado, sampai Bali, dengan hak konsesi ±1.736 km.",
             "Lima ruas belum selesai: Jogja–Solo, Jogja–Bawen, Japek II Selatan, Prosiwangi, Patimban.",
             "Roadmap tiga fase: memperkuat portofolio (2026–2030), memperluas layanan dan pasar, lalu Infrastructure as a Service global.",
             "CPP menjaga strategi tetap terhubung dengan eksekusi melalui planning, portfolio management, dan performance review."],
   related=["d1-1","d1-2","d2-1","d2-5"]),
   headings=["Sharing Session Ricky Ricardo (Group Head Corporate Planning) CPP","Struktur portofolio","RJPP dan visi perusahaan","Roadmap JM","Tugas CPP","Greenfield dan brownfield","Tiga pesan"],
   start="Sharing Session Ricky Ricardo", end=None),
]

MANUAL = {
"Day 1 - Kejasamargaan.txt": [
 "Penjelasan oleh STO Group (Pak Yusuf)",
 "Core Value JM (MOVE)",
 "Standarisasi Proses Bisnis",
 "Sharing Session Dirut (Pak Rivan)",
 "Empat lensa",
 "Smart Toll Road Ecosystem Concept",
 "Visi JM ke depan",
 "Transformasi melalui shifting paradigm",
 "JMTC",
 "TROOPS",
 "Yang harus dijaga",
 "Sharing session dari Pengelolaan Sustainability, Communication, Continuity Development (CCO)",
 "Corporate Branding",
 "Corporate Communication",
 "Media Relation",
 "Sharing Session Ricky Ricardo (Group Head Corporate Planning) CPP",
 "Bisnis konsesi",
 "RJPP = Rencana jangka panjang perusahaan",
 "Roadmap JM",
 "Tugas CPP",
 "Greenfield = Bangun tol dari 0",
 "Pahami konteks",
],
"Sesi 1 Day 2 - Concession Business Planning (Pak Fahmi).txt": [
 "Arah dan fokus bisnis Jasa Marga",
 "Fungsi dan lingkup tugas",
 "Kompensasi tarif dan kebijakan pemerintah",
 "Portofolio konsesi",
 "Karakteristik siklus bisnis jalan tol",
 "Penilaian potensi akuisisi saham",
],
"Sesi 2 Day 2 - Trans Jawa Toll (JTT) (Pak Deri).txt": [
 "Profil dan kepemilikan ruas tol",
 "Perkembangan dan penguatan portofolio",
 "Service provider",
 "Spin off",
 "Pengembangan dan pengelolaan ruas tol",
],
"Sesi 3 Day 2 Tollroad Project Development (TPD).txt": [
 "Fokus dan lingkup bisnis",
 "Skema kerja sama dan investasi",
 "Cara memperoleh hak pengusahaan jalan tol",
 "Pra-studi kelayakan (Pre-Feasibility Study)",
 "Studi kelayakan (Feasibility Study)",
 "Penyusunan dan evaluasi dokumen perencanaan dan perancangan teknis",
 "Pengelolaan dampak lingkungan",
 "Pengadaan dan pembebasan lahan",
 "Istilah penting",
],
"Sesi 4 Day 2 - Jasa Marga Related Business (JMRB) (Mba Ria Allo).txt": [
 "Profil dan peran JMRB",
 "Tiga poros bisnis JMRB",
 "Pengelolaan rest area",
 "Klasifikasi rest area berdasarkan standar PU",
 "Pengembangan bisnis dan sumber pendapatan",
 "Standar operasional dan dukungan UMKM",
 "Peta jalan investasi portofolio",
 "Transformasi rest area",
],
"Sesi 5 Day 2 - Non-Concession Business Management and Investment Group (NCB) (Syafira).txt": [
 "Profil dan lingkup NCB",
 "Ekosistem pengelolaan jalan tol",
 "Ekosistem digital PT JMTO",
 "JM Tollroad Maintenance (JMTM)",
 "Streamlining di NCB",
],
}

EXTRA_TOP = {
"Sesi 3 Day 2 Tollroad Project Development (TPD).txt": ["Istilah penting"],
"Sesi 5 Day 2 - Non-Concession Business Management and Investment Group (NCB) (Syafira).txt": [],
}
EXTRA_CHILD = {
"Sesi 2 Day 3 - Direktorat Operasi (Pak Yoga Tri Anggora).txt": ["Penanganan Kendaraan ODOL"],
"Sesi 3 Day 3 - Accounting & Tax Group (ATA).txt": ["Siklus Konsesi Jalan Tol"],
}

def blocks_of(text):
    raw = text.replace("\r\n","\n").replace("\r","\n")
    parts = re.split(r"\n\s*\n", raw)
    return [p.strip("\n") for p in parts if p.strip()]

def join_blocks(bs):
    return "\n\n".join(b.strip() for b in bs).strip()

def classify(text):
    out=[]
    def is_bullet(s):
        return s.startswith("- ") or s.startswith("• ")
    for b in blocks_of(text):
        lines=[l.rstrip() for l in b.split("\n") if l.strip()]
        if not lines: continue
        if all(is_bullet(l.strip()) for l in lines):
            out.append({"type":"ul","items":[re.sub(r"^[-•]\s+","",l.strip()).strip() for l in lines]})
            continue
        if all(re.match(r"^\d+\.\s+", l.strip()) for l in lines):
            out.append({"type":"ol","items":[re.sub(r"^\d+\.\s+","",l.strip()).strip() for l in lines]})
            continue
        # Numbered steps with indented sub-bullets: keep them as ordered items
        # instead of collapsing the whole block into one paragraph.
        if any(re.match(r"^\d+\.\s+", l.strip()) for l in lines) and all(
            re.match(r"^\d+\.\s+", l.strip()) or is_bullet(l.strip()) for l in lines
        ):
            items=[];cur=None
            for l in lines:
                s=l.strip()
                if re.match(r"^\d+\.\s+",s):
                    if cur:items.append(cur)
                    cur=re.sub(r"^\d+\.\s+","",s).strip()
                elif is_bullet(s):
                    if cur:cur+=" — "+re.sub(r"^[-•]\s+","",s).strip()
                    else:items.append(re.sub(r"^[-•]\s+","",s).strip())
            if cur:items.append(cur)
            out.append({"type":"ol","items":items})
            continue
        if any("->" in l or "→" in l for l in lines):
            steps=[x.strip() for x in re.split(r"->|→", " ".join(lines)) if x.strip()]
            if len(steps)>=2:
                out.append({"type":"flow","steps":steps}); continue
        if len(lines)>=2 and sum(1 for l in lines if re.search(r"\S\s{2,}\S", l))>=max(2,len(lines)-1):
            rows=[]
            for l in lines:
                cells=[c.strip() for c in re.split(r"\s{2,}", l.strip()) if c.strip()]
                if len(cells)>=2: rows.append(cells)
            if len(rows)>=2:
                n=max(len(r) for r in rows)
                rows=[r+[""]*(n-len(r)) for r in rows]
                out.append({"type":"table","headers":rows[0],"rows":rows[1:]}); continue
        if len(lines)>2 and max(len(l) for l in lines)<100 and not any(l.strip().endswith(".") for l in lines):
            out.append({"type":"p","text":"\n".join(lines),"pre":True}); continue
        out.append({"type":"p","text":" ".join(lines)})
    return out

def classify_visual(text):
    """Turn a leading set of short diagram labels into a flow block."""
    blocks = blocks_of(text)
    labels = []
    while blocks and len(labels) < 8:
        b = blocks[0].strip()
        if (len(b) <= 70 and not b.startswith(("Gambar", "Tabel", "Catatan"))
                and not b.endswith((".", ":", ";", "!", "?"))
                and not re.match(r"^\d", b)):
            labels.append(blocks.pop(0).strip())
        else:
            break
    out = []
    if len(labels) >= 2:
        out.append({"type": "flow", "steps": labels})
    if blocks:
        out.extend(classify("\n\n".join(blocks)))
    return out

def modul_chapters(text):
    """Split the JET Roadster visual module into BAB chapters and A-G sections."""
    matches = list(re.finditer(r"(?m)^(\d+)\. BAB (\d+) - (.+)$", text))
    chapters = {}
    for i, m in enumerate(matches):
        end = matches[i+1].start() if i+1 < len(matches) else len(text)
        body = text[m.end():end]
        parts = re.split(r"(?m)^([A-G])\. .*$", body)
        sections = {}
        for j in range(1, len(parts), 2):
            letter = parts[j]
            content = parts[j+1].strip()
            if content:
                sections[letter] = content
        chapters[m.group(2)] = {"title": m.group(3).strip(),
                                "body": body.strip(),
                                "sections": sections}
    return chapters

# Indicator tables per chapter. The .txt source loses the cell boundaries, so the
# cells are kept in their own file, copied from the module PDF.
INDIKATOR_FILE = "modul_indikator.json"
INDIKATOR_HEADERS = ["Indikator", "Definisi / cara membaca", "Sumber bukti"]

def as_indicator_table(blocks, rows):
    """Replace the flattened table paragraphs of section F with one table block.

    Only replaces when the paragraphs hold exactly the same words as the table,
    so a changed source never loses text.
    """
    texts = [b.get("text", "") for b in blocks]
    start = next((i for i, t in enumerate(texts) if t.startswith("Indikator Definisi")), None)
    end = next((i for i, t in enumerate(texts) if t.startswith("Simulasi / permasalahan")), None)
    if start is None or end is None or not rows:
        return blocks
    table = " ".join(INDIKATOR_HEADERS + [c for r in rows for c in r])
    if " ".join(texts[start:end]).split() != table.split():
        print("modul: tabel indikator tidak cocok dengan teks sumber:", table[:80])
        return blocks
    return blocks[:start] + [{"type": "table", "headers": INDIKATOR_HEADERS, "rows": rows}] + blocks[end:]

def split_inline_steps(blocks):
    """"A. 2. B. 3. C." written on one line becomes separate list items."""
    return [dict(b, items=[x for item in b["items"] for x in re.split(r"(?<=\.)\s+\d+\.\s+", item)])
            if b["type"] == "ol" else b for b in blocks]

def enrich_with_modul(sessions, path):
    """Attach the module's deepening sections (B-G) to the matching session."""
    text = open(path, encoding="utf-8").read()
    chapters = modul_chapters(text)
    with open(os.path.join(os.path.dirname(path), INDIKATOR_FILE), encoding="utf-8") as f:
        indicators = json.load(f)
    by_id = {s["id"]: s for s in sessions}
    added = 0
    for num, (sid, topic_title) in MODUL_MAP.items():
        ch = chapters.get(num)
        s = by_id.get(sid)
        if not ch or not s:
            continue
        children = []
        for letter in "BCDEFG":
            ctext = ch["sections"].get(letter)
            if not ctext:
                continue
            cblocks = classify_visual(ctext) if letter == "E" else classify(ctext)
            if letter == "F":
                cblocks = as_indicator_table(cblocks, indicators.get(num))
            if letter == "G":
                cblocks = [dict(c) for c in MODUL_CHARTS.get(num, [])] + cblocks
            children.append({
                "id": f"{sid}-modul{num}-{letter.lower()}",
                "title": MODUL_SECTION_LABELS[letter],
                "content": ctext,
                "blocks": cblocks,
                "children": [],
            })
        if not children:
            body = (ch.get("body") or "").strip()
            if not body:
                continue
            s["topics"].append({
                "id": f"{sid}-modul{num}",
                "title": topic_title,
                "content": body,
                "blocks": split_inline_steps(classify(body)),
                "children": [],
            })
            added += 1
            continue
        intro = ("Materi pendalaman dari Modul Kejasamargaan JET Roadster 2026 "
                 "(bagian B–G). Bagian inti sesi tetap di atas; bagian ini menambahkan "
                 "penjelasan, studi kasus, latihan, panduan praktik, dan laboratorium visual.")
        s["topics"].append({
            "id": f"{sid}-modul{num}",
            "title": topic_title,
            "content": intro,
            "blocks": [{"type": "p", "text": intro}],
            "children": children,
        })
        added += 1
    return chapters, added

ORG = {
 ("d1-1","Penjelasan oleh STO Group"): {"label":"Struktur STO","nodes":[
   {"id":"n0","parent":None,"label":"Direktur Utama","sub":"Rivan A.P."},
   {"id":"n1","parent":"n0","label":"STO","sub":"Transformasi"},
   {"id":"n2","parent":"n1","label":"BOD-1","sub":"Gandes Aisyah"},
   {"id":"n3","parent":"n2","label":"BOD-2 · Coordinator A","sub":"Sari Veronica"},
   {"id":"n4","parent":"n2","label":"BOD-2 · Coordinator B","sub":"Hubby Ramdani"},
   {"id":"n5","parent":"n2","label":"BOD-2 · Coordinator B","sub":"Yusuf Setya"},
 ]},
 ("d2-5","Ekosistem pengelolaan jalan tol"): {"label":"Ekosistem JM","nodes":[
   {"id":"n0","parent":None,"label":"Jasa Marga Group","sub":""},
   {"id":"n1","parent":"n0","label":"Asset Owner","sub":"Jasa Marga (JM)"},
   {"id":"n2","parent":"n0","label":"Asset Manager","sub":"Regional · BUJT · anak perusahaan"},
   {"id":"n3","parent":"n0","label":"Service Provider","sub":"PT JMTO · PT JMTM"},
 ]},
 ("d2-6","IT Planning Department"): {"label":"Struktur IT Group","nodes":[
   {"id":"n0","parent":None,"label":"IT Group","sub":"Dept Head: Bu Ayu"},
   {"id":"n1","parent":"n0","label":"IT Planning","sub":"Strategi & arsitektur TI"},
   {"id":"n2","parent":"n0","label":"IT Development","sub":"Aplikasi & sistem"},
   {"id":"n3","parent":"n0","label":"IT Support & Services","sub":"Service desk & SLA"},
   {"id":"n4","parent":"n0","label":"IT Control & Compliance","sub":"Tata kelola & audit"},
   {"id":"n5","parent":"n0","label":"IT R&D Management","sub":"Riset & inovasi"},
 ]},
 ("d3-1","Tugas utama JMLI Group"): {"label":"Struktur JMLI","nodes":[
   {"id":"n0","parent":None,"label":"JMLI Group","sub":"Pengembangan SDM"},
   {"id":"n1","parent":"n0","label":"Learning","sub":""},
   {"id":"n2","parent":"n0","label":"Beasiswa","sub":""},
   {"id":"n3","parent":"n0","label":"Asesmen","sub":""},
   {"id":"n4","parent":"n0","label":"Rekrutmen","sub":""},
   {"id":"n5","parent":"n0","label":"Learning Journey Jet Roadster","sub":""},
   {"id":"n6","parent":"n0","label":"JM Click Enhancement","sub":""},
   {"id":"n7","parent":"n0","label":"Magang","sub":""},
 ]},
 ("d3-2","Fungsi Direktorat Operasi"): {"label":"Direktorat Operasi","nodes":[
   {"id":"n0","parent":None,"label":"Direktorat Operasi","sub":""},
   {"id":"n1","parent":"n0","label":"Pelayanan Jalan Tol","sub":""},
   {"id":"n2","parent":"n0","label":"Data & Pemodelan Lalu Lintas","sub":""},
   {"id":"n3","parent":"n0","label":"Teknologi Informasi & Peralatan Operasi","sub":""},
 ]},
 ("d3-4","Struktur Operation & Maintenance Management Group"): {"label":"Struktur OMM","nodes":[
   {"id":"n0","parent":None,"label":"OMM","sub":""},
   {"id":"n1","parent":"n0","label":"Toll Collection","sub":""},
   {"id":"n2","parent":"n0","label":"Traffic System","sub":""},
   {"id":"n3","parent":"n0","label":"Maintenance","sub":""},
   {"id":"n4","parent":"n0","label":"Traffic Data Modelling","sub":""},
 ]},
 ("d4-2","Struktur dan ruang lingkup RQHSE"): {"label":"Struktur RQHSE","nodes":[
   {"id":"n0","parent":None,"label":"RQHSE","sub":""},
   {"id":"n1","parent":"n0","label":"Risk Strategy & Business","sub":""},
   {"id":"n2","parent":"n0","label":"Risk Planning & Reporting","sub":""},
   {"id":"n3","parent":"n0","label":"QHSE Management","sub":""},
   {"id":"n4","parent":"n0","label":"ICOFR","sub":""},
 ]},
 ("d4-3","Peran Direktorat Human Capital"): {"label":"Direktorat Human Capital","nodes":[
   {"id":"n0","parent":None,"label":"Human Capital","sub":"Enabler transformasi"},
   {"id":"n1","parent":"n0","label":"HC Development","sub":"Learning & talent"},
   {"id":"n2","parent":"n0","label":"HC Strategy & Performance","sub":"Kebijakan & kinerja"},
   {"id":"n3","parent":"n0","label":"HC Services","sub":"Administrasi & benefit"},
   {"id":"n4","parent":"n0","label":"Organization Development","sub":"Struktur & digitalisasi"},
 ]},
 ("d4-4","Fungsi utama"): {"label":"CX Management Group","nodes":[
   {"id":"n0","parent":None,"label":"Customer Experience Management Group","sub":""},
   {"id":"n1","parent":"n0","label":"Customer Experience","sub":""},
   {"id":"n2","parent":"n0","label":"Innovation Management","sub":""},
   {"id":"n3","parent":"n0","label":"Commercial Marketing","sub":""},
 ]},
 ("d5-3","Peran Procurement & Fixed Asset"): {"label":"Peran PFA","nodes":[
   {"id":"n0","parent":None,"label":"Procurement & Fixed Asset","sub":""},
   {"id":"n1","parent":"n0","label":"Perencanaan & Kebijakan","sub":""},
   {"id":"n2","parent":"n0","label":"Pemilihan Penyedia","sub":""},
   {"id":"n3","parent":"n0","label":"Monitoring & Data Vendor","sub":""},
   {"id":"n4","parent":"n0","label":"Pengelolaan & Pengamanan Aset","sub":""},
   {"id":"n5","parent":"n0","label":"Sarana, Logistik, Arsip","sub":""},
 ]},
 ("d5-4","Struktur dan komposisi"): {"label":"Struktur Legal & Compliance","nodes":[
   {"id":"n0","parent":None,"label":"Direktur Utama","sub":"Rivan A.P."},
   {"id":"n1","parent":"n0","label":"Corssec & CAO","sub":"Trias Andriyanto"},
   {"id":"n2","parent":"n1","label":"Legal and Compliance","sub":"Ivan Mawara"},
   {"id":"n3","parent":"n2","label":"Litigation","sub":"Wildan Firdaus"},
   {"id":"n4","parent":"n2","label":"Regulation","sub":"RR Rizky Putri M"},
   {"id":"n5","parent":"n2","label":"Governance & Compliance","sub":"Ardanty Sista H"},
   {"id":"n6","parent":"n2","label":"Corporate Legal","sub":"Rezy Remadhani P"},
 ]},
}

ORG_IMG = {
 ("d1-4","Sharing Session Ricky Ricardo"): {
   "src":"assets/org/org_cpp.png",
   "label":"Struktur Organisasi — Corporate Planning & Portfolio Management Group (CPP)",
   "caption":"Sumber: Paparan Kejasamargaan MT Jetroadster 2026 (CPP)"
 },
 ("d2-1","Fungsi dan lingkup tugas"): {
   "src":"assets/org/org_cbp.png",
   "label":"Struktur Organisasi — Concession Business Planning Group (CBP)",
   "caption":"Sumber: Paparan Kejasamargaan MT Jetroadster 2026 (CBP)"
 },
 ("d2-3","Fokus dan lingkup bisnis"): {
   "src":"assets/org/org_tpd.png",
   "label":"Struktur Organisasi — Toll Project Development Group (TPD)",
   "caption":"Sumber: Paparan Kejasamargaan MT Jetroadster 2026 (TPD)"
 },
}

def clean_meta(blocks, title):
    out=[]; meta_lines=[]
    patterns=[r"^Narasumber\s*:",r"^Group Head\s*:",r"^Direktur Utama\s*:",r"^Materi\s*:",r"^Tanggal\s*:",r"^Sumber\s*:",r"^Catatan\s*:",r"^Sesi inspiratif\s*:",r"^Transkrip otomatis",r"^Acuan kerja\s*:",r"^Di bawah"]
    for b in blocks:
        if b.strip()==title: continue
        if any(re.match(p,b.strip(),re.I) for p in patterns):
            meta_lines.append(b.strip()); continue
        out.append(b)
    return out, meta_lines

def parse_manual(blocks, headings):
    topics=[]; cur=None; prefix=[]
    for b in blocks:
        first=b.split("\n")[0].strip()
        hit=None
        for h in headings:
            if first==h or first.startswith(h):
                hit=h; break
        if hit:
            if cur: topics.append(cur)
            cur={"title":hit,"content":[]}
            rest=first[len(hit):].strip()
            if rest: cur["content"].append(rest)
            restb="\n".join(b.split("\n")[1:]).strip()
            if restb: cur["content"].append(restb)
        else:
            if cur is None:
                prefix.append(b)
            else:
                cur["content"].append(b)
    if cur: topics.append(cur)
    # drop empty topics
    return [t for t in topics if join_blocks(t["content"]) or True], prefix

def parse_numbered(blocks, extra_top=None, extra_child=None):
    extra_top=extra_top or []; extra_child=extra_child or []
    topics=[]; cur=None; child=None; expected=1; intro=[]
    for b in blocks:
        first=b.split("\n")[0].strip(); single=(len(b.split("\n"))==1)
        mtop=re.match(r"^(\d+)\.\s+(.+)$", first)
        msub=re.match(r"^(\d+)\.(\d+)\s+(.+)$", first)
        mlet=re.match(r"^([A-Za-z])\.\s+(.+)$", first)
        if single and mtop and int(mtop.group(1))==expected:
            if cur: topics.append(cur)
            cur={"title":mtop.group(2).strip(),"content":[]}; child=None
            expected+=1
            continue
        if single and msub and cur:
            child={"title":msub.group(3).strip(),"content":[]}
            cur.setdefault("children",[]).append(child)
            continue
        if single and first in extra_top:
            if cur: topics.append(cur)
            cur={"title":first,"content":[]}; child=None
            continue
        if single and first in extra_child and cur:
            child={"title":first,"content":[]}
            cur.setdefault("children",[]).append(child)
            continue
        if single and mlet and cur:
            child={"title":mlet.group(2).strip(),"content":[]}
            cur.setdefault("children",[]).append(child)
            continue
        if cur is None:
            intro.append(b)
        elif child is not None:
            child["content"].append(b)
        else:
            cur["content"].append(b)
    if cur: topics.append(cur)
    return topics, intro

def finalize_session(meta, topics, intro, fn, path, meta_lines):
    clean_topics=[]
    for i,t in enumerate(topics):
        content=join_blocks(t["content"])
        if meta["id"]=="d1-1" and t["title"].lower().startswith("penjelasan oleh sto"):
            content=content.split("Strukturnya")[0].replace("Di bawah Dirut","").strip()
        blocks=classify(content)
        ch=[]
        for j,c in enumerate(t.get("children",[])):
            ctext=join_blocks(c["content"])
            ch.append({"id":f'{meta["id"]}-t{i+1}-{j+1}',"title":c["title"],
                       "content":ctext,"blocks":classify(ctext),"children":[]})
        for (sid,tkey),org in ORG.items():
            if sid==meta["id"] and t["title"].lower().startswith(tkey.lower()):
                blocks.insert(0,{"type":"org","label":org["label"],"nodes":org["nodes"]})
        for (sid,tkey),img in ORG_IMG.items():
            if sid==meta["id"] and t["title"].lower().startswith(tkey.lower()):
                blocks.insert(0,{"type":"image","src":img["src"],"label":img["label"],"caption":img["caption"]})
        clean_topics.append({"id":f'{meta["id"]}-t{i+1}',"title":t["title"],
                             "content":content,"blocks":blocks,"children":ch})
    overview=meta.get("overview","")
    if overview:
        pass
    elif intro:
        overview=join_blocks(intro)
    elif clean_topics:
        overview=join_blocks(clean_topics[0]["content"].split("\n\n")[:2])
    s=dict(meta)
    s.update({
      "sourceFile":fn,
      "sourceLabel":fn.replace(".txt",""),
      "overview":overview.strip(),
      "overviewBlocks":classify(overview.strip()),
      "metaLines":meta_lines,
      "topics":clean_topics,
      "updatedAt": datetime.fromtimestamp(os.path.getmtime(path)).isoformat(),
    })
    return s

def build():
    sessions=[]; sources=[]
    for fn in sorted(os.listdir(SRC)):
        if not fn.lower().endswith(".txt"): continue
        if fn == MODUL_FILE: continue
        path=os.path.join(SRC,fn)
        text=open(path,encoding="utf-8").read()
        blocks=blocks_of(text)
        title=blocks[0].strip() if blocks else fn
        if fn=="Day 1 - Kejasamargaan.txt":
            blocks2, meta_lines = clean_meta(blocks, title)
            for cfg in DAY1:
                chunk=[]
                on=False
                for b in blocks2:
                    first=b.split("\n")[0].strip()
                    if cfg.get("start") and first.startswith(cfg["start"]): on=True
                    if cfg.get("end") and first.startswith(cfg["end"]): break
                    if on: chunk.append(b)
                topics, intro = parse_manual(chunk, cfg["headings"])
                s=finalize_session(cfg["meta"], topics, intro, fn, path, meta_lines)
                sessions.append(s)
            sources.append({"file":fn,"sessionId":DAY1[0]["meta"]["id"],"bytes":os.path.getsize(path),"modified":datetime.fromtimestamp(os.path.getmtime(path)).strftime("%Y-%m-%d %H:%M")})
            continue
        meta=META[fn]
        blocks2, meta_lines = clean_meta(blocks, title)
        if fn in MANUAL:
            topics, intro = parse_manual(blocks2, MANUAL[fn])
        else:
            topics, intro = parse_numbered(blocks2, EXTRA_TOP.get(fn), EXTRA_CHILD.get(fn))
        s=finalize_session(meta, topics, intro, fn, path, meta_lines)
        sessions.append(s)
        sources.append({"file":fn,"sessionId":s["id"],"bytes":os.path.getsize(path),"modified":datetime.fromtimestamp(os.path.getmtime(path)).strftime("%Y-%m-%d %H:%M")})
    byday={}
    for s in sessions: byday.setdefault(s["day"],[]).append(s)
    for d in byday: byday[d].sort(key=lambda x:(x["number"] or 0))
    ordered=[]
    for d in sorted(byday): ordered.extend(byday[d])

    modul_path=os.path.join(SRC,MODUL_FILE)
    if os.path.isfile(modul_path):
        chapters, modul_added = enrich_with_modul(ordered, modul_path)
        sources.append({"file":MODUL_FILE,"sessionId":"multiple",
                        "bytes":os.path.getsize(modul_path),
                        "modified":datetime.fromtimestamp(os.path.getmtime(modul_path)).strftime("%Y-%m-%d %H:%M")})
        print(f"modul: {len(chapters)} bab, {modul_added} sesi diperkaya")

    glossary=[
      ("RJPP","Rencana Jangka Panjang Perusahaan; dasar penyusunan RSTI dan RKAP."),
      ("RSTI","Rencana Strategis Teknologi Informasi, diturunkan dari RJPP."),
      ("RKAP TI","Rencana Kerja dan Anggaran Perusahaan bidang Teknologi Informasi."),
      ("SPM","Standar Pelayanan Minimal yang wajib dipenuhi dalam penyelenggaraan jalan tol."),
      ("BPJT","Badan Pengatur Jalan Tol di bawah Kementerian Pekerjaan Umum."),
      ("BUJT","Badan Usaha Jalan Tol yang memegang hak pengusahaan jalan tol."),
      ("KPBU","Kerja Sama Pemerintah dengan Badan Usaha dalam penyediaan infrastruktur."),
      ("Greenfield","Pengembangan jalan tol baru dari nol."),
      ("Brownfield","Akuisisi atau pengambilalihan jalan tol yang sudah ada."),
      ("ROW","Right of Way: ruang/bidang tanah yang diperlukan untuk jalan tol."),
      ("AMDAL","Analisis Mengenai Dampak Lingkungan Hidup."),
      ("KA-ANDAL","Kerangka Acuan Analisis Dampak Lingkungan Hidup."),
      ("ANDAL","Analisis Dampak Lingkungan Hidup."),
      ("RKL","Rencana Pengelolaan Lingkungan Hidup."),
      ("RPL","Rencana Pemantauan Lingkungan Hidup."),
      ("Penlok","Penetapan Lokasi untuk pengadaan tanah pembangunan jalan tol."),
      ("EBITDA","Earnings Before Interest, Taxes, Depreciation, and Amortization."),
      ("ICR","Interest Coverage Ratio; indikator kemampuan membayar bunga."),
      ("SLA","Service Level Agreement; standar layanan dan target kinerja."),
      ("SISPULTOL","Sistem Pengumpulan Tol."),
      ("SLFF","Single Lane Free Flow: transaksi tanpa berhenti penuh di satu lajur."),
      ("MLFF","Multi Lane Free Flow: transaksi tanpa berhenti di beberapa lajur."),
      ("RFID","Radio Frequency Identification untuk identifikasi kendaraan."),
      ("AVC","Automated Vehicle Classification; klasifikasi kendaraan otomatis."),
      ("WIM","Weigh In Motion; pengukuran berat kendaraan saat bergerak."),
      ("ODOL","Over Dimension Over Loading; kendaraan melebihi dimensi/muatan."),
      ("iRAP","International Road Assessment Programme; penilaian keselamatan jalan dengan Star Rating."),
      ("EWS","Early Warning System untuk peringatan dini kondisi operasional."),
      ("PJU","Penerangan Jalan Umum."),
      ("JIMMS","Jasa Marga Integrated Maintenance Management System."),
      ("TROOPS","Tollroad Real-Time Operational Oversight Performance System."),
      ("JMTC","Jasa Marga Tollroad Command Center; pusat kendali operasional."),
      ("ATIS","Advanced Traveler Information System."),
      ("ITS","Intelligent Transportation System."),
      ("DMS","Dynamic Message Sign; papan informasi lalu lintas dinamis."),
      ("DSC","Dynamic Speed Limit; batas kecepatan yang menyesuaikan kondisi."),
      ("ATA","Accounting & Tax Group."),
      ("PPh 21/26","Pajak penghasilan atas penghasilan orang pribadi, dalam dan luar negeri."),
      ("PPh 22","Pajak penghasilan terkait impor dan transaksi tertentu."),
      ("PPh 4(2)","Pajak penghasilan final untuk objek tertentu."),
      ("PPN","Pajak Pertambahan Nilai atas barang/jasa kena pajak."),
      ("PBB","Pajak Bumi dan Bangunan."),
      ("PPh 25","Angsuran pajak penghasilan berkala."),
      ("PPh 29","Kekurangan pembayaran pajak penghasilan tahunan."),
      ("ICOFR","Internal Control over Financial Reporting."),
      ("SMAP","Sistem Manajemen Anti Penyuapan berbasis ISO 37001."),
      ("WBS","Whistleblowing System."),
      ("GCG","Good Corporate Governance."),
      ("DRJM","Daftar Rekanan Jasa Marga; database penyedia."),
      ("RUP","Rencana Umum Pengadaan."),
      ("RAB","Rencana Anggaran Biaya."),
      ("VfM","Value for Money: nilai optimal atas biaya, kualitas, manfaat, dan risiko."),
      ("EVP","Employee Value Proposition."),
      ("LNA","Learning Need Analysis."),
      ("MT","Management Trainee."),
      ("Kartap","Karyawan Tetap."),
      ("THR","Tunjangan Hari Raya."),
      ("TCO","Total Cost of Ownership."),
      ("EX/CX/BX/MX/TX","Employee, Customer, Business, Multiple, dan Total Experience."),
      ("CX100","Indikator pengalaman pelanggan: Ease, Emotion, Effectiveness."),
      ("JMIC","Jasa Marga Innovation Competition."),
      ("TKMPN","Temu Karya Mutu dan Produktivitas Nasional."),
      ("I2RI","Indonesia Infrastructure Research and Innovation Institute."),
      ("KIK-EBA","Kontrak Investasi Kolektif Efek Beragun Aset."),
      ("MTN","Medium Term Notes; surat utang jangka menengah."),
      ("PPJT","Perjanjian Pengusahaan Jalan Tol; dasar hak dan kewajiban pengusahaan jalan tol."),
      ("CAPEX","Capital Expenditure; belanja modal untuk aset jangka panjang."),
      ("OPEX","Operational Expenditure; biaya operasional rutin."),
      ("IRR","Internal Rate of Return; tingkat pengembalian internal suatu investasi."),
      ("DSCR","Debt Service Coverage Ratio; kemampuan arus kas menutup pembayaran utang."),
      ("SROI","Social Return on Investment; nilai manfaat sosial dibandingkan investasi."),
      ("PoC","Proof of Concept; pembuktian awal bahwa suatu solusi layak diuji."),
      ("RASCI","Responsible, Accountable, Support, Consulted, Informed; matriks peran dalam proses."),
      ("RCM","Risk Control Matrix; matriks yang menghubungkan risiko dengan kontrol."),
      ("SIT","System Integration Testing; pengujian integrasi antar sistem."),
      ("UAT","User Acceptance Testing; pengujian penerimaan oleh pengguna."),
      ("RTO","Recovery Time Objective; sasaran waktu pemulihan layanan."),
      ("RPO","Recovery Point Objective; batas data yang boleh hilang saat pemulihan."),
      ("OBU","On Board Unit; perangkat di kendaraan untuk transaksi tol elektronik."),
      ("IRI","International Roughness Index; indikator kerataan permukaan jalan."),
      ("PCI","Pavement Condition Index; indeks kondisi perkerasan jalan."),
      ("FWD","Falling Weight Deflectometer; alat pengukur lendutan struktur perkerasan."),
      ("SFC","Side Force Coefficient; koefisien gesekan permukaan jalan."),
      ("HCD","Human Capital Development; pengembangan kapabilitas dan talenta."),
      ("HCS","Human Capital Services; layanan administrasi dan kesejahteraan karyawan."),
      ("SoD","Segregation of Duties; pemisahan tugas untuk mengurangi risiko penyalahgunaan."),
    ]
    glossary=[{"term":t,"definition":d} for t,d in glossary]

    paths=[
      {"id":"path-foundation","title":"Fondasi Jasa Marga","description":"Transformasi, budaya, portofolio, dan cara JM melihat bisnis jalan tol.","sessions":["d1-1","d1-2","d1-3","d1-4","d2-1","d2-2","d5-1","d4-4","d5-4"],"icon":"01"},
      {"id":"path-business","title":"Bisnis & Portofolio","description":"Konsesi, proyek, bisnis terkait, non-konsesi, dan pendanaan.","sessions":["d2-1","d2-2","d2-3","d2-4","d2-5","d4-5"],"icon":"02"},
      {"id":"path-operations","title":"Operasi, Preservasi & Teknologi","description":"Dari command center dan transaksi sampai pemeliharaan jalan tol.","sessions":["d2-6","d3-2","d3-4","d3-5","d3-6","d4-4"],"icon":"03"},
      {"id":"path-finance-risk","title":"Keuangan, Risiko & Kepatuhan","description":"Akuntansi, pajak, manajemen risiko, pengadaan, dan legal compliance.","sessions":["d3-3","d4-1","d4-2","d5-3","d5-4"],"icon":"04"},
      {"id":"path-people","title":"People, Culture & Leadership","description":"HC ecosystem, layanan karyawan, talenta, dan 7 Habits.","sessions":["d3-1","d5-1","d5-2","d4-3","d4-2"],"icon":"05"},
      {"id":"path-office","title":"Microsoft Office Intermediate","description":"Excel data management, analytics, dashboard, dan Word professional documents.","sessions":["d6-1"],"icon":"06"},
    ]

    office_sections=[
      {"heading":"Cara memakai cheat sheet ini","type":"ol","items":[
        "Baca bagian konsep dulu, lalu buka Excel/Word dan praktikkan contoh yang sama.",
        "Untuk setiap fungsi, pahami tiga hal: kapan dipakai, sintaksnya, dan apa hasilnya.",
        "Jangan hafal semua sekaligus. Kuasai IF, lookup, Pivot, Styles, dan Mail Merge lebih dulu.",
        "Setelah praktik, cek bagian kesalahan umum agar tidak mengulang masalah yang sama.",
        "Gunakan bagian latihan terbimbing sebagai ujian kecil sebelum post-test.",
      ]},
      {"heading":"Excel — fungsi logika (detail)","type":"table",
       "headers":["Fungsi","Sintaks","Contoh","Penjelasan"],
       "rows":[
         ["IF","=IF(kondisi, nilai_jika_benar, nilai_jika_salah)","=IF(A2>=75,\"Lulus\",\"Tidak\")","Dipakai saat hanya ada satu syarat. Hasil bisa teks, angka, atau referensi sel."],
         ["Nested IF","=IF(k1,v1,IF(k2,v2,v3))","=IF(A2>=90,\"A\",IF(A2>=75,\"B\",\"C\"))","Dipakai untuk beberapa tingkat nilai. Susun dari syarat paling ketat ke paling longgar."],
         ["AND","=AND(k1,k2,...)","=IF(AND(A2>=75,B2>=75),\"Lulus\",\"Tidak\")","Semua syarat harus benar. Cocok untuk kelulusan yang butuh nilai dan kehadiran."],
         ["OR","=OR(k1,k2,...)","=IF(OR(A2=\"A\",A2=\"B\"),\"Prioritas\",\"Normal\")","Cukup satu syarat benar. Cocok untuk kategori yang punya beberapa pemicu."],
         ["IFERROR","=IFERROR(rumus, nilai_pengganti)","=IFERROR(VLOOKUP(A2,D:F,2,FALSE),\"Tidak ditemukan\")","Mengganti #N/A atau #VALUE! dengan pesan yang lebih mudah dipahami."],
       ]},
      {"heading":"Excel — lookup & referensi (detail)","type":"table",
       "headers":["Fungsi","Sintaks","Contoh","Catatan penting"],
       "rows":[
         ["VLOOKUP","=VLOOKUP(nilai_kunci, range_tabel, nomor_kolom, FALSE)","=VLOOKUP(A2,$D$2:$F$100,3,FALSE)","Kolom kunci harus di paling kiri. FALSE = exact match. Kunci range dengan $ agar tidak bergeser."],
         ["HLOOKUP","=HLOOKUP(nilai_kunci, range, nomor_baris, FALSE)","=HLOOKUP(B1,$B$2:$H$5,4,FALSE)","Versi horizontal dari VLOOKUP; kunci ada di baris paling atas."],
         ["XLOOKUP","=XLOOKUP(nilai_kunci, range_kunci, range_hasil, \"Tidak ada\")","=XLOOKUP(A2,D:D,F:F,\"Tidak ada\")","Lebih fleksibel dari VLOOKUP; tidak tergantung posisi kolom. Tersedia di Excel versi baru."],
         ["INDEX","=INDEX(range_hasil, nomor_baris, [nomor_kolom])","=INDEX(F:F,MATCH(A2,D:D,0))","Mengambil nilai pada posisi tertentu dari range hasil."],
         ["MATCH","=MATCH(nilai_kunci, range_kunci, 0)","=MATCH(A2,D:D,0)","Mencari posisi nilai. Angka 0 berarti exact match."],
         ["INDEX + MATCH","=INDEX(hasil, MATCH(kunci, range_kunci, 0))","=INDEX(F:F,MATCH(A2,D:D,0))","Kombinasi lookup dua arah; lebih aman saat kolom bergeser."],
       ]},
      {"heading":"Excel — bersihkan & standarkan data","type":"table",
       "headers":["Alat","Contoh","Kapan dipakai","Tips"],
       "rows":[
         ["TRIM","=TRIM(A2)","Ada spasi ganda atau spasi di ujung teks","Bandingkan LEN sebelum/sesudah untuk melihat selisih."],
         ["CLEAN","=CLEAN(A2)","Data impor punya karakter aneh/tak terlihat","Gabungkan dengan TRIM: =TRIM(CLEAN(A2))."],
         ["PROPER / UPPER / LOWER","=PROPER(A2)","Nama atau kategori ditulis tidak konsisten","PROPER untuk nama, UPPER untuk kode, LOWER untuk email."],
         ["SUBSTITUTE","=SUBSTITUTE(A2,\".\",\"\")","Mau menghapus titik, spasi, atau simbol tertentu","Bisa bersarang untuk beberapa simbol."],
         ["Text to Columns","Data > Text to Columns","Satu kolom berisi beberapa informasi","Pilih delimiter yang benar; cek preview sebelum Next."],
         ["Remove Duplicates","Data > Remove Duplicates","Ada baris yang berulang","Pilih kolom kunci dengan hati-hati; backup data dulu."],
         ["Filter / Sort","Data > Filter / Sort","Mencari nilai kosong atau tidak wajar","Sort A-Z untuk melihat pola; filter blanks untuk cek data hilang."],
         ["Data Validation","Data > Data Validation","Ingin membatasi input ke depan","Tetapkan tipe data, rentang, dan pesan error yang jelas."],
       ]},
      {"heading":"Excel — Pivot Table langkah demi langkah","type":"ol","items":[
        "Pastikan data berbentuk tabel: satu baris header, tidak ada baris/kolom kosong di tengah, dan tiap kolom berisi satu jenis informasi.",
        "Klik salah satu sel data, lalu Insert > PivotTable > New Worksheet.",
        "Tentukan field: Rows untuk kategori, Columns untuk pembanding, Values untuk angka yang dihitung, Filters untuk menyaring.",
        "Ganti agregasi Values dari Sum ke Count/Average jika data bukan angka yang perlu dijumlahkan.",
        "Buat PivotChart dari PivotTable agar tren dan perbandingan lebih mudah dibaca.",
        "Tambahkan Slicer (Insert > Slicer) supaya filter bisa diklik langsung.",
        "Rapikan angka: Format Cells, hilangkan desimal yang tidak perlu, dan beri label satuan.",
        "Refresh PivotTable setiap data sumber berubah (PivotTable Analyze > Refresh).",
      ]},
      {"heading":"Excel — forecasting & dashboard","type":"ol","items":[
        "Forecasting: susun data historis dalam urutan waktu yang konsisten (harian/bulanan), tanpa baris kosong.",
        "Pilih range data, lalu Data > Forecast Sheet. Excel membuat sheet baru berisi proyeksi dan grafik.",
        "Atur Forecast End dan Confidence Interval; semakin lebar interval, semakin besar ketidakpastian.",
        "Baca hasil sebagai perkiraan, bukan kepastian. Jelaskan asumsi datanya.",
        "Dashboard: tentukan 3–5 KPI utama, lalu pilih grafik yang paling tepat (line untuk tren, bar untuk perbandingan, donut untuk proporsi).",
        "Susun layout: judul dan periode di atas, KPI di baris pertama, grafik detail di bawah, slicer di sisi yang mudah dijangkau.",
        "Beri satuan, sumber data, dan tanggal update. Hindari grafik 3D dan warna berlebihan.",
      ]},
      {"heading":"Word — dokumen profesional (detail)","type":"table",
       "headers":["Fitur","Langkah","Penjelasan","Tips"],
       "rows":[
         ["Styles","Home > Styles > Heading 1/2/3","Menyamakan format judul dan subjudul di seluruh dokumen","Gunakan Heading untuk struktur, bukan sekadar memperbesar font."],
         ["Table of Contents","References > Table of Contents > Automatic","Membuat daftar isi dari Heading Styles","Update Field setelah menambah/menghapus bagian."],
         ["Multilevel Numbering","Home > Multilevel List","Penomoran bab, subbab, dan poin yang konsisten","Hubungkan level list ke Heading agar nomor ikut struktur."],
         ["Section Break","Layout > Breaks > Next Page","Memisahkan bagian dengan header/footer atau orientasi berbeda","Section Break berbeda dari Page Break; pilih sesuai kebutuhan."],
         ["Header & Footer","Insert > Header / Footer","Menampilkan judul, halaman, atau logo di setiap halaman","Matikan Link to Previous jika tiap section butuh header berbeda."],
         ["Footnotes","References > Insert Footnote","Catatan tambahan di bawah halaman","Gunakan untuk sumber atau penjelasan singkat, bukan isi utama."],
         ["Captions","References > Insert Caption","Label otomatis untuk gambar/tabel","Pilih posisi caption dan konsisten di seluruh dokumen."],
         ["Cross-reference","References > Cross-reference","Rujukan otomatis ke bab, gambar, atau tabel","Update field setelah nomor berubah."],
       ]},
      {"heading":"Word — Mail Merge langkah demi langkah","type":"ol","items":[
        "Siapkan sumber data di Excel: satu baris header, satu baris per penerima, tidak ada kolom gabungan.",
        "Buka dokumen utama di Word, lalu Mailings > Start Mail Merge > Letters (atau Labels/Envelopes).",
        "Pilih Select Recipients > Use an Existing List, lalu pilih file Excel dan sheet yang benar.",
        "Letakkan kursor, klik Insert Merge Field untuk menyisipkan nama, alamat, atau field lain.",
        "Klik Preview Results dan cek beberapa penerima; pastikan tidak ada field kosong atau salah posisi.",
        "Atur Finish & Merge > Edit Individual Documents untuk memeriksa semua hasil sebelum mencetak.",
        "Cetak atau kirim. Simpan dokumen utama agar bisa dipakai lagi dengan sumber data baru.",
      ]},
      {"heading":"Word — review & kolaborasi","type":"table",
       "headers":["Alat","Fungsi","Cara pakai","Tips"],
       "rows":[
         ["Track Changes","Merekam setiap perubahan","Review > Track Changes","Gunakan nama penulis yang jelas; terima/tolak revisi satu per satu."],
         ["Comments","Catatan tanpa mengubah isi","Review > New Comment","Selesaikan komentar yang sudah ditangani agar dokumen tidak penuh."],
         ["Compare / Combine","Membandingkan dua versi","Review > Compare > Compare Documents","Simpan versi asli dan versi revisi dengan nama file yang jelas."],
         ["Master Document","Menggabungkan beberapa dokumen","View > Outline > Show Document > Insert","Gunakan untuk dokumen besar; simpan semua subdokumen di folder yang sama."],
         ["OneDrive","Penyimpanan dan versi cloud","File > Save As > OneDrive","Aktifkan AutoSave dan cek version history bila perlu."],
         ["SharePoint","Kolaborasi tim","File > Save As > SharePoint site","Atur izin akses: siapa yang boleh edit dan siapa hanya melihat."],
       ]},
      {"heading":"Shortcut yang paling sering dipakai","type":"table",
       "headers":["Shortcut","Fungsi","Berlaku di"],
       "rows":[
         ["Ctrl + C / V / X","Copy, paste, cut","Excel & Word"],
         ["Ctrl + Z / Y","Undo / redo","Excel & Word"],
         ["Ctrl + S","Simpan","Excel & Word"],
         ["Ctrl + F","Cari","Excel & Word"],
         ["Ctrl + Arrow","Lompat ke ujung data","Excel"],
         ["Ctrl + Shift + L","Aktifkan filter","Excel"],
         ["Alt + =","AutoSum","Excel"],
         ["F4","Ubah referensi absolut / ulangi aksi","Excel & Word"],
         ["Ctrl + Enter","Isi semua sel terpilih","Excel"],
         ["Ctrl + Shift + N","Format normal (Word)","Word"],
       ]},
      {"heading":"Latihan terbimbing (30–45 menit)","type":"ol","items":[
        "Buat tabel 20 baris berisi nama, divisi, nilai, dan tanggal. Bersihkan spasi dengan TRIM dan duplikat dengan Remove Duplicates.",
        "Buat kolom Status dengan IF dan kolom Kategori dengan nested IF/AND.",
        "Buat tabel referensi kecil, lalu ambil nilai menggunakan VLOOKUP dan INDEX+MATCH.",
        "Buat Pivot Table: jumlah peserta per divisi dan rata-rata nilai per kategori.",
        "Buat PivotChart dan Slicer, lalu susun dashboard sederhana dengan 3 KPI.",
        "Buat data historis 12 bulan dan coba Forecast Sheet.",
        "Di Word, buat dokumen 5 halaman dengan Heading, TOC, footnote, caption, dan nomor halaman.",
        "Buat surat Mail Merge dari data Excel dan review hasilnya dengan Track Changes.",
      ]},
      {"heading":"Kesalahan umum yang harus dihindari","type":"ul","items":[
        "VLOOKUP gagal karena kolom kunci tidak di paling kiri atau range tidak dikunci dengan $.",
        "IF bersarang sulit dibaca karena urutan syarat tidak dari ketat ke longgar.",
        "PivotTable tidak ter-refresh setelah data sumber berubah.",
        "Angka terbaca sebagai teks karena ada spasi/karakter tersembunyi; bersihkan dengan TRIM/CLEAN.",
        "TOC atau cross-reference tidak update setelah dokumen berubah; klik Update Field.",
        "Mail Merge salah karena header Excel tidak konsisten atau ada baris kosong.",
        "Dokumen Word dipecah dengan Page Break padahal butuh Section Break untuk header/footer berbeda.",
      ]},
      {"heading":"Batas materi ini","type":"ul","items":[
        "Sesi ini berhenti sebelum bagian otomatisasi pemrograman.",
        "Fokus Excel: data cleaning, logika, lookup, Pivot, forecasting, dashboard.",
        "Fokus Word: formatting, dokumen profesional, daftar/tabel, Mail Merge, kolaborasi.",
      ]},
    ]
    cheatsheets=[]
    for s in ordered:
      if s["id"]=="d6-1":
        cheatsheets.append({"id":"cs-"+s["id"],"sessionId":s["id"],"title":s["title"],
          "subtitle":"Cheat sheet detail Excel & Word Intermediate",
          "sections":office_sections})
        continue
      txt=json.dumps(s,ensure_ascii=False).lower()
      terms=[g for g in glossary if g["term"].lower() in txt][:10]
      overview=(s.get("overview") or (s["topics"][0].get("content","") if s.get("topics") else "")).strip()
      rows=[]
      for t in s.get("topics",[]):
        if len(rows)>=60: break
        snippet=(t.get("content") or " ".join(b.get("text","") for b in t.get("blocks",[]))).strip().replace("\n"," ")
        rows.append([t["title"], (snippet[:220]+"…") if len(snippet)>220 else snippet])
        for c in t.get("children",[]):
          if len(rows)>=60: break
          csnippet=(c.get("content") or " ".join(b.get("text","") for b in c.get("blocks",[]))).strip().replace("\n"," ")
          rows.append(["↳ "+c["title"], (csnippet[:220]+"…") if len(csnippet)>220 else csnippet])
      flows=[]
      for t in s.get("topics",[]):
        for b in t.get("blocks",[]):
          if b.get("type")=="flow" and b.get("steps"):
            flows.append(" → ".join(b["steps"]))
      sections=[
        {"heading":"Ringkasan singkat","type":"p","text":overview[:700] if overview else "Lihat topik di bawah."},
        {"heading":"Yang harus dipahami","type":"ul","items":s.get("takeaways") or s.get("keyTakeaways") or s.get("objectives",[])},
        {"heading":"Topik per bagian","type":"table","headers":["Topik","Poin utama"],"rows":rows},
      ]
      if flows:
        sections.append({"heading":"Alur / proses","type":"ol","items":flows[:6]})
      sections += [
        {"heading":"Istilah kunci","type":"ul","items":[f'{g["term"]}: {g["definition"]}' for g in terms]},
        {"heading":"Cek pemahaman","type":"ul","items":[f"Jelaskan inti topik: {t['title']}" for t in s.get("topics",[])[:6]]},
        {"heading":"Sumber","type":"ul","items":[s.get("sourceFile","-")+(" · "+s["date"] if s.get("date") else "")]},
      ]
      cheatsheets.append({"id":"cs-"+s["id"],"sessionId":s["id"],"title":s["title"],
        "subtitle":"Cheat sheet ringkas sesi","sections":sections})

    supa_url=os.environ.get("SUPABASE_URL","").strip()
    supa_key=os.environ.get("SUPABASE_ANON_KEY","").strip()
    org_images=[{"sid":sid,"tkey":tkey,"block":{"type":"image","src":img["src"],"label":img["label"],"caption":img["caption"]}} for (sid,tkey),img in ORG_IMG.items()]
    data={
      "meta":{"title":"Jasa Marga Knowledge Hub","subtitle":"Corporate Learning Knowledge Platform","version":"1.0.0","builtAt":datetime.now().isoformat(),"description":f"Knowledge hub dari {len(sources)} catatan sesi Kejasamargaan Day 1–Day 5.","sourceCount":len(sources),"supabase":{"url":supa_url,"key":supa_key},"orgImages":org_images},
      "categories":sorted({s["category"] for s in ordered}),
      "sessions":ordered,
      "paths":paths,
      "glossary":glossary,
      "cheatsheets":cheatsheets,
      "sources":sources,
    }
    with open(os.path.join(BASE,"knowledge.json"),"w",encoding="utf-8") as f:
        json.dump(data,f,ensure_ascii=False,indent=1)
    with open(os.path.join(BASE,"data.js"),"w",encoding="utf-8") as f:
        f.write("window.KNOWLEDGE_DATA = "+json.dumps(data,ensure_ascii=False)+";\n")
    logo64=base64.b64encode(open(LOGO,"rb").read()).decode()
    with open(os.path.join(BASE,"logo.txt"),"w",encoding="utf-8") as f: f.write(logo64)
    # assemble standalone index.html
    tmpl=open(os.path.join(BASE,"template.html"),encoding="utf-8").read()
    css=open(os.path.join(BASE,"app.css"),encoding="utf-8").read()
    js=open(os.path.join(BASE,"app.js"),encoding="utf-8").read()
    # Public HTML shell contains no learning content. Content is fetched from
    # Supabase only after authentication; knowledge.json in the repo is allowed
    # to remain public (the content itself is not sensitive).
    shell={"meta":data["meta"],"categories":[],"sessions":[],"paths":[],"glossary":[],"cheatsheets":[],"sources":[]}
    embedded=shell if (supa_url and supa_key) else data
    html=(tmpl.replace("__CSS__",css).replace("__JS__",js)
          .replace("__LOGO__","data:image/png;base64,"+logo64)
          .replace("__DATA__",json.dumps(embedded,ensure_ascii=False)))
    with open(os.path.join(BASE,"index.html"),"w",encoding="utf-8") as f: f.write(html)
    # stats report
    stats={
      "sessions":len(ordered),
      "topics":sum(len(s["topics"]) for s in ordered),
      "subtopics":sum(len(t["children"]) for s in ordered for t in s["topics"]),
      "sources":len(sources),
      "words":sum(len((t["content"]+" "+" ".join(c["content"] for c in t["children"])).split()) for s in ordered for t in s["topics"]),
    }
    print(json.dumps(stats,ensure_ascii=False,indent=2))
    for s in ordered:
        print(s["id"], "topics",len(s["topics"]),"sub",sum(len(t["children"]) for t in s["topics"]),"overview",len(s["overview"]))
if __name__=="__main__":
    build()
