-- Quiz bank for JM Knowledge Hub.
-- Run in Supabase SQL Editor after creating the project.
-- The overall quiz selects one random question per learning session (25 total).
-- A session quiz selects 10 random questions from that session's question bank.

create table if not exists public.quiz_sessions (
  id text primary key,
  title text not null,
  day smallint not null check (day between 1 and 5),
  session_number smallint not null check (session_number > 0)
);

create table if not exists public.quiz_questions (
  id text primary key,
  session_id text not null references public.quiz_sessions(id) on delete cascade,
  question text not null,
  correct_answer text not null,
  explanation text not null,
  source_ref text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists quiz_questions_session_active_idx
  on public.quiz_questions (session_id)
  where active;

alter table public.quiz_sessions enable row level security;
alter table public.quiz_questions enable row level security;

revoke all on public.quiz_sessions from public, anon, authenticated;
revoke all on public.quiz_questions from public, anon, authenticated;

insert into public.quiz_sessions (id, title, day, session_number) values
  ('d1-1', 'STO Group', 1, 1),
  ('d1-2', 'Sharing Session Direktur Utama', 1, 2),
  ('d1-3', 'Sustainability, Communication & Corporate Affairs', 1, 3),
  ('d1-4', 'Corporate Planning', 1, 4),
  ('d2-1', 'Concession Business Planning', 2, 1),
  ('d2-2', 'Trans Jawa Toll', 2, 2),
  ('d2-3', 'Tollroad Project Development', 2, 3),
  ('d2-4', 'Jasa Marga Related Business', 2, 4),
  ('d2-5', 'Non-Concession Business Management and Investment', 2, 5),
  ('d2-6', 'IT Group', 2, 6),
  ('d3-1', 'Jasa Marga Learning Institute', 3, 1),
  ('d3-2', 'Direktorat Operasi', 3, 2),
  ('d3-3', 'Accounting & Tax Group', 3, 3),
  ('d3-4', 'Operation & Maintenance Management Group', 3, 4),
  ('d3-5', 'JMTO, Command Center dan Travoy', 3, 5),
  ('d3-6', 'Jasa Marga Tollroad Maintenance', 3, 6),
  ('d4-1', 'Direktur Keuangan dan Manajemen Risiko', 4, 1),
  ('d4-2', 'Risk, Quality, Health, Safety and Environment', 4, 2),
  ('d4-3', 'Human Capital dan The 7 Habits', 4, 3),
  ('d4-4', 'Customer Experience Management', 4, 4),
  ('d4-5', 'Corporate Finance and Investor Relations', 4, 5),
  ('d5-1', 'Human Capital Development', 5, 1),
  ('d5-2', 'Human Capital Services', 5, 2),
  ('d5-3', 'Procurement & Fixed Asset Group', 5, 3),
  ('d5-4', 'Legal and Compliance Group', 5, 4)
on conflict (id) do update set
  title = excluded.title,
  day = excluded.day,
  session_number = excluded.session_number;

-- Each answer is stored separately from distractors. The RPC builds four
-- randomized choices from distinct answers in the same session's bank.
insert into public.quiz_questions (id, session_id, question, correct_answer, explanation, source_ref) values
  ('d1-1-q01', 'd1-1', 'Apa mandat utama STO Group di Jasa Marga?', 'Memimpin, merencanakan, dan mengimplementasikan transformasi', 'STO menggerakkan transformasi strategis dan budaya perusahaan.', 'Handbook §2.1; Materi d1-1'),
  ('d1-1-q02', 'd1-1', 'Di bawah siapa STO Group berada?', 'Direktur Utama', 'Catatan sesi menempatkan STO langsung di bawah Direktur Utama.', 'Handbook §2.1; Materi d1-1'),
  ('d1-1-q03', 'd1-1', 'Apa kepanjangan nilai inti MOVE?', 'Modern, Optimis, Valuable, Excellence', 'MOVE merangkum empat nilai inti Jasa Marga.', 'Handbook §2.3; Materi d1-1'),
  ('d1-1-q04', 'd1-1', 'Perilaku apa yang sesuai dengan nilai Modern?', 'Inovatif, tanggap, dan terus belajar', 'Nilai Modern mendorong keterbukaan pada perubahan dan pembelajaran.', 'Handbook §2.3; Materi d1-1'),
  ('d1-1-q05', 'd1-1', 'Apa makna nilai Valuable?', 'Menciptakan nilai yang bermanfaat dan solutif', 'Valuable berarti memberi kontribusi dan solusi yang bernilai.', 'Handbook §2.3; Materi d1-1'),
  ('d1-1-q06', 'd1-1', 'Instrumen apa yang menggambarkan alur proses bisnis pada Level 4?', 'Flowchart BPMN', 'Daftar induk proses mencakup Level 0–3; BPMN digunakan pada Level 4.', 'Handbook §2.6; Materi d1-1'),
  ('d1-1-q07', 'd1-1', 'Apa fungsi Risk Control Matrix (RCM) dalam proses bisnis?', 'Memetakan risiko proses dan kontrol yang menanganinya', 'RCM mengaitkan risiko pada proses dengan kontrol terkait.', 'Handbook §2.6; Materi d1-1'),
  ('d1-1-q08', 'd1-1', 'Apa yang dijelaskan oleh matriks RASCI?', 'Pembagian peran dan tanggung jawab dalam proses', 'RASCI membedakan Responsible, Accountable, Supportive, Consulted, dan Informed.', 'Handbook §2.6; Materi d1-1'),
  ('d1-1-q09', 'd1-1', 'Apa pesan utama konsep infraculture?', 'Jasa Marga membangun pengalaman dan layanan, bukan hanya infrastruktur fisik', 'Infraculture menambahkan dimensi layanan sepenuh hati pada infrastruktur.', 'Handbook §2.4; Materi d1-1'),
  ('d1-1-q10', 'd1-1', 'Siapa yang diharapkan menjadi teladan budaya perusahaan?', 'Pimpinan', 'Budaya diperkuat saat pimpinan lebih dahulu menampilkan perilaku yang diharapkan.', 'Handbook §2.3; Materi d1-1'),

  ('d1-2-q01', 'd1-2', 'Berapa ruas jalan tol yang disebut berada dalam hak konsesi Jasa Marga?', '36 ruas', 'Handbook menyebut 36 ruas dengan total hak konsesi sekitar 1.736 km.', 'Handbook §1; Materi d1-2'),
  ('d1-2-q02', 'd1-2', 'Berapa perkiraan kendaraan yang menggunakan jaringan Jasa Marga per hari?', '3,6 juta kendaraan', 'Angka tersebut menggambarkan skala layanan dan kepercayaan pengguna.', 'Handbook §1; Materi d1-2'),
  ('d1-2-q03', 'd1-2', 'Apa tantangan utama yang disebut terkait perilaku pengguna jalan tol?', 'Mengelola asimetri perilaku pengguna yang beragam', 'Komuter, logistik, dan pemudik memakai jaringan yang sama dengan kebutuhan berbeda.', 'Handbook §1; Materi d1-2'),
  ('d1-2-q04', 'd1-2', 'Apa tiga arah yang menggambarkan transformasi perusahaan?', 'Customer centric, data driven, dan connected ecosystem', 'Ketiganya menempatkan kebutuhan pengguna, data, dan integrasi sebagai fokus.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q05', 'd1-2', 'Apa empat prinsip layanan operasional yang disebut dalam handbook?', 'Safer Journey, Seamless Service, Predictable Travel, Comfort Travel', 'Prinsip tersebut merangkum pengalaman perjalanan yang diupayakan.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q06', 'd1-2', 'Apa urutan siklus perbaikan yang digunakan dalam prinsip operasional?', 'Plan, Act, Evaluate, Improve', 'Siklus ini menghubungkan perencanaan, tindakan, evaluasi, dan perbaikan.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q07', 'd1-2', 'Apa yang menjadi keluaran utama Smart Digital System bagi pengguna?', 'Informasi perjalanan real-time melalui kanal seperti Travoy', 'Data sensor, kamera, AI, dan ITS diolah menjadi informasi yang berguna.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q08', 'd1-2', 'Apa arti green ecosystem dalam Smart Toll Road Ecosystem?', 'Mengelola jejak karbon dan mendukung pemantauan kendaraan listrik', 'Contohnya kalkulasi jejak karbon dan pelacakan EV untuk SPKLU.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q09', 'd1-2', 'Apa urutan perubahan paradigma operasi yang disebutkan?', 'Awareness, peningkatan kapabilitas, implementasi', 'Perubahan dimulai dengan kesadaran, dilanjutkan kapabilitas, lalu penerapan.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q10', 'd1-2', 'Apa arti pendekatan operasi yang bergerak dari monitoring ke predicting?', 'Mengantisipasi kondisi berikutnya, bukan hanya memantau kondisi saat ini', 'Analitik dan data digunakan untuk memperkirakan kejadian dan kebutuhan.', 'Handbook §2.5; Materi d1-2'),

  ('d1-3-q01', 'd1-3', 'Apa empat fungsi utama area CCO dalam catatan sesi?', 'ESG dan TJSL, branding, komunikasi korporat, corporate affairs dan protocol', 'Area CCO mencakup keberlanjutan, persepsi, narasi, dan legitimasi formal.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q02', 'd1-3', 'Apa fokus utama Corporate Branding?', 'Positioning, diferensiasi, dan persepsi publik', 'Branding menjawab bagaimana perusahaan ingin dipersepsikan dan dibedakan.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q03', 'd1-3', 'Apa peran Corporate Communication?', 'Mengelola narasi dan melindungi kepercayaan', 'Fungsi ini juga mencakup hubungan media dan komunikasi krisis.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q04', 'd1-3', 'Apa urutan siklus media relation?', 'Planning, Execution, Amplifying, Monitoring and Evaluation', 'Siklus dimulai dari perencanaan dan ditutup dengan pemantauan serta evaluasi.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q05', 'd1-3', 'Apa tujuan Corporate Affairs dan Protocol?', 'Membangun dukungan dan legitimasi formal dengan pemangku kepentingan', 'Fungsi ini menjangkau pemerintah, lembaga, dan kebutuhan protokoler.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q06', 'd1-3', 'Dalam konteks proyek tol, kapan komunikasi dengan masyarakat menjadi penting?', 'Saat pembukaan lahan dapat menimbulkan gesekan sosial', 'CCO membantu memitigasi gesekan yang terkait pembukaan lahan dan dampaknya.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q07', 'd1-3', 'Manakah contoh alat media relation yang disebut dalam materi?', 'Press release', 'Press release termasuk alat komunikasi media bersama briefing dan conference.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q08', 'd1-3', 'Apa yang ditangani dalam crisis communication?', 'Komunikasi perusahaan ketika terjadi situasi krisis', 'Corporate Communication mengelola narasi dan respons komunikasi krisis.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q09', 'd1-3', 'Apa landasan substansi keberlanjutan dalam struktur CCO?', 'ESG dan TJSL', 'Departemen ESG dan TJSL disebut sebagai substansi dan pondasi keberlanjutan.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q10', 'd1-3', 'Mengapa hubungan media perlu disertai monitoring dan evaluasi?', 'Untuk menilai pelaksanaan komunikasi dan hasilnya', 'Monitoring dan evaluasi merupakan tahap akhir siklus media relation.', 'Handbook §6.2; Materi d1-3'),

  ('d1-4-q01', 'd1-4', 'Apa kepanjangan RJPP?', 'Rencana Jangka Panjang Perusahaan', 'RJPP menjadi dokumen induk arah jangka panjang perusahaan.', 'Handbook §1; Materi d1-4'),
  ('d1-4-q02', 'd1-4', 'Apa tiga kegiatan utama Corporate Planning?', 'Strategic planning, portfolio management, corporate performance review', 'CPP menghubungkan strategi dengan pelaksanaan melalui tiga kegiatan ini.', 'Handbook §3.1; Materi d1-4'),
  ('d1-4-q03', 'd1-4', 'Apa fokus Fase 1 roadmap perusahaan 2026–2030?', 'Memperkuat portofolio dan layanan', 'Roadmap melanjutkan penguatan dengan perluasan layanan/pasar dan aspirasi global.', 'Handbook §1; Materi d1-4'),
  ('d1-4-q04', 'd1-4', 'Apa arti greenfield dalam pengembangan jalan tol?', 'Membangun jalan tol baru dari awal', 'Greenfield merupakan pembangunan baru, berbeda dari akuisisi brownfield.', 'Handbook §3.1; Materi d1-4'),
  ('d1-4-q05', 'd1-4', 'Apa arti brownfield dalam investasi jalan tol?', 'Mengakuisisi atau mengambil alih jalan tol yang sudah ada', 'Brownfield berfokus pada aset yang telah dibangun atau beroperasi.', 'Handbook §3.1; Materi d1-4'),
  ('d1-4-q06', 'd1-4', 'Apa urutan umum jalur investasi jalan tol?', 'Kajian, konstruksi, operasi, lalu optimisasi', 'Tahapan tersebut mencerminkan siklus investasi dan operasi jalan tol.', 'Handbook §3.1; Materi d1-4'),
  ('d1-4-q07', 'd1-4', 'Apa tiga kebiasaan dasar yang disarankan bagi perencana?', 'Memahami konteks, menggunakan data, dan memikirkan dampak', 'Kebiasaan ini membantu menjaga perencanaan tetap relevan dan berbasis bukti.', 'Handbook §3.1; Materi d1-4'),
  ('d1-4-q08', 'd1-4', 'Apa aspirasi jangka panjang dalam Fase 3 roadmap?', 'Menjadi Infrastructure as a Service global', 'Roadmap bergerak dari penguatan portofolio menuju perluasan pasar dan aspirasi global.', 'Handbook §1; Materi d1-4'),
  ('d1-4-q09', 'd1-4', 'Apa orientasi horizon operasi jangka pendek 2025–2029?', 'Mengoptimalkan portofolio yang ada dan memahami pelanggan', 'Horizon pendek menekankan optimalisasi aset serta keterlibatan dengan pelanggan.', 'Handbook §1; Materi d1-4'),
  ('d1-4-q10', 'd1-4', 'Apa pertimbangan penting dalam menilai proyek jalan tol sejak awal?', 'Konteks, data, dan dampak strategis proyek', 'Corporate Planning menghubungkan kajian dengan eksekusi dan kinerja perusahaan.', 'Handbook §3.1; Materi d1-4'),

  ('d2-1-q01', 'd2-1', 'Apa fokus investasi yang diminta untuk diperkuat Jasa Marga?', 'Akuisisi jalan tol eksisting atau brownfield', 'Catatan menyebut pembangunan greenfield makin sulit feasible pada kondisi ekonomi saat ini.', 'Handbook §1, §3.2; Materi d2-1'),
  ('d2-1-q02', 'd2-1', 'Apa syarat utama penyesuaian tarif tol berkala?', 'Dapat dilakukan tiap dua tahun mengikuti inflasi jika SPM terpenuhi', 'Pemenuhan Standar Pelayanan Minimum menjadi prasyarat penyesuaian tarif.', 'Handbook §1; Materi d2-1'),
  ('d2-1-q03', 'd2-1', 'Apa arti kompensasi tarif dalam materi sesi?', 'Kompensasi ketika kebijakan pemerintah memengaruhi tarif di luar PPJT', 'Contohnya akses tol yang muncul karena kebijakan pemerintah.', 'Handbook §1; Materi d2-1'),
  ('d2-1-q04', 'd2-1', 'Berapa ambang EBITDA margin yang disebut untuk menilai akuisisi saham?', 'Di atas 50%', 'Indikator yang dicatat meliputi EBITDA margin >50%, ICR >1x, dan Net Debt/EBITDA <15x.', 'Handbook §3.2; Materi d2-1'),
  ('d2-1-q05', 'd2-1', 'Apa yang diukur Interest Coverage Ratio (ICR)?', 'Kemampuan laba untuk menutup beban bunga', 'ICR di atas 1x menunjukkan laba melebihi beban bunga.', 'Handbook §3.2; Materi d2-1'),
  ('d2-1-q06', 'd2-1', 'Berapa batas Net Debt to EBITDA dalam indikator akuisisi yang dicatat?', 'Di bawah 15 kali', 'Rasio ini menunjukkan utang bersih relatif terhadap kemampuan laba operasi.', 'Handbook §3.2; Materi d2-1'),
  ('d2-1-q07', 'd2-1', 'Apa tiga fase siklus hidup bisnis jalan tol?', 'Konstruksi, payback, dan mature', 'Arus kas awal negatif, kemudian investasi kembali, lalu lalu lintas dan arus kas lebih stabil.', 'Handbook §1; Materi d2-1'),
  ('d2-1-q08', 'd2-1', 'Siapa regulator yang menyelenggarakan lelang konsesi jalan tol?', 'BPJT di bawah Kementerian PU', 'BPJT mengatur penyelenggaraan lelang konsesi jalan tol.', 'Handbook §1; Materi d2-1'),
  ('d2-1-q09', 'd2-1', 'Apa salah satu faktor penentu pemenang lelang konsesi?', 'Penawaran tarif terendah per kilometer', 'Tarif merupakan salah satu faktor yang dipertimbangkan dalam lelang.', 'Handbook §1; Materi d2-1'),
  ('d2-1-q10', 'd2-1', 'Apa yang dimaksud SPM dalam keputusan penyesuaian tarif?', 'Standar pelayanan minimum jalan tol', 'SPM menjadi acuan mutu layanan dan salah satu prasyarat kenaikan tarif.', 'Handbook §1, §4.2; Materi d2-1'),

  ('d2-2-q01', 'd2-2', 'Empat kelompok ruas mana yang dikelola PT JTT?', 'Jakarta–Cikampek, Palimanan–Kanci, Semarang A/B/C, Surabaya–Gempol', 'Portofolio JTT mencakup empat kelompok ruas Trans Jawa tersebut.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q02', 'd2-2', 'Apa fungsi Service Level Agreement (SLA) antara JTT dan service provider?', 'Menetapkan standar layanan, tanggung jawab, dan target kinerja', 'SLA menjadi dasar pengelolaan hubungan layanan antarentitas.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q03', 'd2-2', 'Apa arti spin off?', 'Memisahkan unit bisnis menjadi perusahaan tersendiri', 'Spin off dapat membentuk anak atau cucu perusahaan dan disertai pelepasan saham.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q04', 'd2-2', 'Apa fokus operasional utama JTT?', 'Mengoperasikan ruas tol yang sudah beroperasi', 'Ruas yang masih dalam tahap konstruksi bukan fokus operasi JTT.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q05', 'd2-2', 'Apakah Probolinggo–Banyuwangi disebut sebagai ruas di bawah JTT?', 'Tidak, ruas tersebut masih dalam tahap konstruksi', 'Handbook menyebut Probolinggo–Banyuwangi tidak berada di bawah JTT.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q06', 'd2-2', 'Entitas internal grup mana yang mendukung operasi JTT?', 'JMTO, JMTM, dan JMRB', 'Dukungan service provider diatur melalui SLA.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q07', 'd2-2', 'Apa milestone pengembangan JTT yang disebut untuk 2019?', 'Pengembangan MBZ', 'Catatan menyebut penguatan portofolio pada 2024 dan pengembangan MBZ pada 2019.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q08', 'd2-2', 'Apa bentuk penguatan portofolio JTT pada 2024?', 'Buyback RDPT MIET dan KIK DINFRA serta akuisisi PT LMJ dan PT TOL', 'Langkah tersebut disebut sebagai penguatan portofolio JTT pada 2024.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q09', 'd2-2', 'Mengapa SLA penting dalam hubungan service provider?', 'Agar standar, tanggung jawab, dan target layanan disepakati', 'SLA memperjelas ekspektasi kinerja bagi pihak pemberi dan penerima layanan.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q10', 'd2-2', 'Siapa pemegang konsesi yang bertanggung jawab atas ruas jalan tol?', 'BUJT', 'BUJT bertanggung jawab atas pembiayaan, pembangunan, operasi, dan pemeliharaan konsesi.', 'Handbook §3.4; Materi d2-2'),

  ('d2-3-q01', 'd2-3', 'Apa fokus utama Tollroad Project Development?', 'Pengembangan jalan tol baru atau greenfield', 'TPD mengembangkan proyek baru beserta potensi bisnis di dalam dan sekitar jalan.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q02', 'd2-3', 'Apa arti proyek solicited?', 'Proyek yang berasal dari prakarsa atau perencanaan pemerintah', 'Berbeda dari unsolicited yang diusulkan badan usaha.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q03', 'd2-3', 'Apa arti proyek unsolicited?', 'Proyek yang diusulkan badan usaha untuk dievaluasi pemerintah', 'Prakarsa berasal dari badan usaha, lalu dievaluasi pemerintah.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q04', 'd2-3', 'Apa tujuan utama pra-studi kelayakan (Pre-FS)?', 'Menilai potensi awal dan merekomendasikan trase serta kelayakan rencana', 'Pre-FS menggunakan data sekunder dan analisis alternatif trase untuk rekomendasi awal.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q05', 'd2-3', 'Aspek apa saja yang termasuk dalam studi kelayakan (FS)?', 'Hukum, teknis, ekonomi-komersial, lingkungan-sosial, kerja sama, dan risiko', 'FS mencakup kajian lintas aspek dan tindak lanjut proyek.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q06', 'd2-3', 'Apa fungsi RKL dalam dokumen AMDAL?', 'Merencanakan pengelolaan untuk mencegah atau menangani dampak lingkungan', 'RKL adalah Rencana Pengelolaan Lingkungan.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q07', 'd2-3', 'Apa fungsi RPL dalam dokumen AMDAL?', 'Merencanakan pemantauan dampak lingkungan', 'RPL adalah Rencana Pemantauan Lingkungan.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q08', 'd2-3', 'Seberapa sering laporan RKL-RPL disampaikan menurut handbook?', 'Setiap enam bulan', 'Pelaksanaan RKL dan RPL dilaporkan berkala setiap enam bulan.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q09', 'd2-3', 'Apa yang ditetapkan melalui Penlok?', 'Lokasi pembangunan untuk kepentingan umum oleh Gubernur', 'Penlok menjadi dasar hukum untuk melanjutkan proses pengadaan tanah.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q10', 'd2-3', 'Apa kepanjangan ROW dalam perencanaan jalan tol?', 'Right of Way, lahan yang dibutuhkan untuk membangun dan mengoperasikan jalan', 'ROW Plan menjelaskan batas dan luas area yang perlu dibebaskan.', 'Handbook §3.4; Materi d2-3'),

  ('d2-4-q01', 'd2-4', 'Apa peran utama JMRB dalam grup Jasa Marga?', 'Mengembangkan pendapatan non-tol', 'JMRB mengelola rest area, pengembangan area, iklan, utilitas, dan bisnis terkait.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q02', 'd2-4', 'Apa tiga poros bisnis JMRB?', 'Rest area, pengembangan area, serta iklan, utilitas, dan lainnya', 'Tiga poros tersebut mengoptimalkan aset dan sumber pendapatan non-tol.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q03', 'd2-4', 'Fasilitas apa yang membedakan rest area tipe A?', 'Memiliki fasilitas paling lengkap, termasuk SPBU', 'Tipe B tidak memiliki SPBU dan tipe C lebih terbatas atau sementara.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q04', 'd2-4', 'Apa ciri utama rest area tipe B?', 'Memiliki fasilitas umum tetapi tidak memiliki SPBU', 'Fasilitas umum dapat mencakup tempat makan, toilet, dan tempat ibadah.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q05', 'd2-4', 'Untuk apa rest area tipe C biasanya digunakan?', 'Fasilitas terbatas yang sering bersifat sementara, misalnya saat mudik', 'Klasifikasi tipe C berbeda dari fasilitas lengkap tipe A.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q06', 'd2-4', 'Berapa alokasi lahan minimum yang disebut untuk UMKM?', 'Lebih dari 30%', 'Handbook menyebut alokasi lahan UMKM lebih dari 30 persen.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q07', 'd2-4', 'Apa perubahan konsep rest area dari transit area menjadi destination area?', 'Menjadi tempat yang juga menarik untuk belanja, wisata, dan aktivitas lain', 'Transformasi memperluas fungsi rest area melampaui kebutuhan singgah dasar.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q08', 'd2-4', 'Bagaimana operasional rest area dipantau menurut materi?', 'Dengan Smart Monitoring 24/7', 'Pemantauan mendukung konsistensi standar layanan di berbagai lokasi.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q09', 'd2-4', 'Apa contoh sumber pendapatan komersial di Travoy Rest?', 'Tenant F&B, iklan, kios temporer, naming rights, dan kemitraan', 'Pendapatan dapat berasal dari tenant, promosi, media, dan mitra strategis.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q10', 'd2-4', 'Apa arah peta jalan investasi JMRB yang disebutkan?', 'Wisata tematik, industrial hub, dan retail outlet', 'Peta jalan tersebut memperluas pemanfaatan aset di sekitar jaringan tol.', 'Handbook §3.5; Materi d2-4'),

  ('d2-5-q01', 'd2-5', 'Apa cakupan utama NCB?', 'Mengelola bisnis non-konsesi dan investasi serta membina JMTO dan JMTM', 'NCB mengendalikan lini prospektif, pengoperasian, dan preservasi.', 'Handbook §3.6; Materi d2-5'),
  ('d2-5-q02', 'd2-5', 'Apa arti streamlining dalam konteks NCB?', 'Menyederhanakan struktur, proses, atau portofolio demi efisiensi', 'Streamlining juga dapat mencakup konsolidasi entitas tertentu.', 'Handbook §3.6; Materi d2-5'),
  ('d2-5-q03', 'd2-5', 'Entitas mana yang disebut dalam catatan streamlining NCB?', 'AJP dan JRB', 'Catatan menyebut AJP dan JRB; nama lengkap AJP perlu dikonfirmasi.', 'Handbook §3.6; Materi d2-5'),
  ('d2-5-q04', 'd2-5', 'Dalam model tiga peran strategis, siapa yang menjadi asset owner?', 'Jasa Marga sebagai induk', 'Asset owner menentukan arah strategis dan kepemimpinan atas aset.', 'Handbook §1; Materi d2-5'),
  ('d2-5-q05', 'd2-5', 'Entitas mana yang biasanya bertindak sebagai service provider jalan tol?', 'JMTO dan JMTM', 'JMTO mendukung operasi, sedangkan JMTM mendukung pemeliharaan dan preservasi.', 'Handbook §1; Materi d2-5'),
  ('d2-5-q06', 'd2-5', 'Siapa yang biasanya bertindak sebagai asset manager?', 'Regional, BUJT, dan anak perusahaan terkait', 'Asset manager merencanakan, mengelola, memantau, dan mengevaluasi aset.', 'Handbook §1; Materi d2-5'),
  ('d2-5-q07', 'd2-5', 'Apa fungsi asset operator dalam service provider?', 'Mengelola lalu lintas dan transaksi', 'Service provider juga memiliki fungsi asset maintainer dan asset optimizer.', 'Handbook §1; Materi d2-5'),
  ('d2-5-q08', 'd2-5', 'Apa fokus fungsi asset maintainer?', 'Pemeliharaan dan preservasi aset', 'Fungsi ini menjaga aset tetap laik dan sesuai standar pelayanan.', 'Handbook §1; Materi d2-5'),
  ('d2-5-q09', 'd2-5', 'Apa fokus fungsi asset optimizer?', 'Mengoptimalkan pemanfaatan aset dan total cost of ownership', 'Asset optimizer mengupayakan nilai aset secara menyeluruh.', 'Handbook §1; Materi d2-5'),
  ('d2-5-q10', 'd2-5', 'Apa kepanjangan Tupoksi?', 'Tugas Pokok dan Fungsi', 'Tupoksi menjelaskan mandat dan fungsi suatu unit.', 'Handbook §3.6; Materi d2-5'),

  ('d2-6-q01', 'd2-6', 'Apa keluaran utama rantai perencanaan TI dari RJPP?', 'RSTI, lalu RKAP TI tahunan', 'RJPP diturunkan ke rencana strategis TI dan kemudian ke anggaran tahunan TI.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q02', 'd2-6', 'Apa peran IT Planning?', 'Menyelaraskan strategi, arsitektur, program, dan investasi TI dengan bisnis', 'Perencanaan menghubungkan arah bisnis dengan kebutuhan dan layanan TI.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q03', 'd2-6', 'Apa tanggung jawab utama IT Development?', 'Membangun dan menguji aplikasi serta sistem informasi', 'Tahapannya mencakup desain, implementasi, QA, persiapan, sosialisasi, dan rilis.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q04', 'd2-6', 'Kapan pendekatan Waterfall biasanya sesuai?', 'Saat kebutuhan proyek relatif pasti dan tahapan dapat dilakukan berurutan', 'Waterfall menuntaskan tahap secara bertahap sebelum masuk ke tahap berikutnya.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q05', 'd2-6', 'Kapan pendekatan Agile lebih sesuai?', 'Saat kebutuhan dapat berubah dan pekerjaan dapat ditinjau dalam sprint', 'Agile menggunakan siklus pendek dan review berkala.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q06', 'd2-6', 'Apa cakupan IT Support and Services?', 'Service Desk, SLA, dukungan teknis, keamanan, backup, dan DRC', 'Fungsi ini memastikan layanan TI tersedia dan didukung.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q07', 'd2-6', 'Apa yang dijaga IT Control and Compliance?', 'Tata kelola, risiko, kepatuhan, hak akses, audit, dan pengendalian data', 'Kontrol memastikan sistem dan data dikelola sesuai ketentuan.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q08', 'd2-6', 'Apa fokus IT R&D Management?', 'Riset dan eksplorasi teknologi baru untuk mendukung inovasi', 'Materi mencatat fungsi riset dan eksplorasi teknologi.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q09', 'd2-6', 'Apa kepanjangan DRC dalam layanan TI?', 'Disaster Recovery Center', 'DRC mendukung pemulihan layanan ketika terjadi gangguan atau bencana.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q10', 'd2-6', 'Ke mana karyawan mengajukan masalah laptop atau gangguan jaringan?', 'Help Desk atau Service Desk TI', 'Help Desk menangani permintaan instalasi, perangkat, aplikasi, jaringan, dan bantuan teknis.', 'Handbook §9.1; Materi d2-6'),

  ('d3-1-q01', 'd3-1', 'Apa kepanjangan LNA dalam pengembangan kompetensi?', 'Learning Need Analysis', 'LNA mengidentifikasi kesenjangan kompetensi saat ini dengan kompetensi yang dibutuhkan.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q02', 'd3-1', 'Pada tingkat apa LNA dilakukan?', 'Korporasi, unit, dan individu', 'Analisis kebutuhan belajar mencakup tiga tingkat tersebut.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q03', 'd3-1', 'Apa tujuan program Primary?', 'Membangun kompetensi dasar dan kompetensi kerja', 'Primary merupakan salah satu program pembelajaran JMLI.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q04', 'd3-1', 'Apa fungsi program Booster?', 'Memperkuat kompetensi yang sudah dimiliki', 'Booster memperkuat kompetensi yang telah ada.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q05', 'd3-1', 'Apa tujuan program Improvement?', 'Menutup kesenjangan kompetensi agar sesuai kebutuhan perusahaan', 'Improvement membantu peserta mengikuti tuntutan kompetensi perusahaan.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q06', 'd3-1', 'Berapa jumlah Learning Academy yang disebutkan?', 'Lima', 'Academy mencakup Project Development, Leadership Development, Business Support, Technological Innovation, dan Operational Services.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q07', 'd3-1', 'Apa contoh bidang dalam Learning Academy?', 'Operational Services', 'Salah satu dari lima academy adalah Operational Services.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q08', 'd3-1', 'Apa prinsip kurikulum berbasis kompetensi?', 'Belajar hari ini, tumbuhkan kompetensi, majukan karier besok', 'Kurikulum menghubungkan pembelajaran dengan kompetensi dan perkembangan karier.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q09', 'd3-1', 'Apa yang menjadi dasar pemilihan program pembelajaran?', 'Hasil analisis kesenjangan kompetensi dari LNA', 'LNA menjadi dasar untuk menentukan kebutuhan dan program belajar.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q10', 'd3-1', 'Apa salah satu fokus beasiswa 2026–2027 yang disebutkan?', 'Teknik sipil dan transportasi atau bidang computer science terkait', 'Prioritas tersebut mendukung kompetensi infrastruktur, TI, digitalisasi, dan inovasi.', 'Handbook §8.1; Materi d3-1'),

  ('d3-2-q01', 'd3-2', 'Apa tiga fungsi utama Direktorat Operasi?', 'Pelayanan jalan tol, data dan pemodelan lalu lintas, teknologi dan peralatan operasi', 'Ketiga fungsi menggabungkan layanan, analitik lalu lintas, dan teknologi operasional.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q02', 'd3-2', 'Apa tugas Direktorat Operasi terkait data lalu lintas?', 'Mengelola, menganalisis, dan memodelkan data untuk proyeksi serta keputusan', 'Analisis mendukung pemahaman kondisi dan kebutuhan operasional.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q03', 'd3-2', 'Apa kepanjangan BPJT?', 'Badan Pengatur Jalan Tol', 'BPJT berada di bawah Kementerian PU dan menyelenggarakan lelang konsesi.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q04', 'd3-2', 'Berapa rata-rata masa konsesi jalan tol yang disebutkan?', 'Sekitar 40 tahun', 'Masa konsesi yang panjang membuat pengelolaan aset bersifat jangka panjang.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q05', 'd3-2', 'Apa kebutuhan utama daily commuter?', 'Kelancaran, waktu tempuh konsisten, dan keandalan', 'Komuter harian menggunakan tol rutin untuk bekerja.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q06', 'd3-2', 'Apa kebutuhan utama occasional user?', 'Petunjuk mudah dipahami dan fasilitas yang mudah digunakan', 'Pengguna yang tidak rutin membutuhkan informasi dan akses yang jelas.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q07', 'd3-2', 'Siapa yang disebut bertanggung jawab atas preservasi saat ini?', 'Direktorat Teknik', 'Handbook membedakan pemilik layanan dan entitas pendukung pelaksanaan.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q08', 'd3-2', 'Apa fungsi JMTO dalam ekosistem operasi?', 'Mendukung transaksi dan pelayanan lalu lintas sehari-hari', 'JMTO menjadi service provider untuk kegiatan operasional jalan tol.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q09', 'd3-2', 'Apa fungsi JMTM dalam ekosistem operasi?', 'Mendukung pemeliharaan dan pengelolaan infrastruktur', 'JMTM menjalankan pekerjaan preservasi dan pemeliharaan di lapangan.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q10', 'd3-2', 'Siapa yang menyelenggarakan lelang konsesi jalan tol?', 'BPJT', 'BPJT berperan sebagai badan pengatur jalan tol di bawah Kementerian PU.', 'Handbook §4.1; Materi d3-2'),

  ('d3-3-q01', 'd3-3', 'Apa empat area yang dikelola ATA?', 'Transaksi keuangan, cash flow management, akuntansi, dan pajak', 'ATA mengelola serta mengawasi kegiatan keuangan tersebut.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q02', 'd3-3', 'Apa yang dimaksud uang muka dalam proses pembayaran?', 'Dana di awal untuk mendukung kegiatan yang dipertanggungjawabkan kemudian', 'Pertanggungjawaban disampaikan setelah dana digunakan.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q03', 'd3-3', 'Apa yang dimaksud reimbursement?', 'Penggantian dana pribadi karyawan untuk keperluan perusahaan dengan bukti', 'Penggantian memerlukan dokumen pertanggungjawaban.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q04', 'd3-3', 'Departemen mana yang memeriksa kelengkapan dan kewajiban pembayaran?', 'Payable Department', 'Setelah unit menyiapkan dokumen, Payable memeriksa kelengkapan pembayaran.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q05', 'd3-3', 'Departemen mana yang memeriksa aspek perpajakan dokumen?', 'Tax Department', 'Pemeriksaan pajak dilakukan setelah pemeriksaan Payable.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q06', 'd3-3', 'Apa kepanjangan PPN?', 'Pajak Pertambahan Nilai', 'PPN dikenakan atas barang atau jasa kena pajak.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q07', 'd3-3', 'Apa fungsi rekonsiliasi bank bulanan?', 'Mencari selisih antara catatan internal dan data bank', 'Rekonsiliasi memastikan catatan penerimaan sesuai dengan rekening koran.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q08', 'd3-3', 'Apa tiga kegiatan cash management?', 'Perencanaan dana, pengeluaran dana, dan rekonsiliasi dana', 'Pengelolaan kas yang baik membantu menjaga likuiditas.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q09', 'd3-3', 'Apa lima tahap akuntansi yang disebutkan?', 'Identifikasi, pencatatan, klasifikasi, pengolahan, dan pelaporan', 'Tahapan tersebut menggambarkan proses akuntansi dari awal sampai laporan.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q10', 'd3-3', 'Apa sumber pendapatan utama ketika jalan tol memasuki fase operasi?', 'Pendapatan tol dari pengguna jalan', 'Fase konstruksi dan operasi memiliki karakter pencatatan yang berbeda.', 'Handbook §7.3; Materi d3-3'),

  ('d3-4-q01', 'd3-4', 'Apa empat fungsi utama OMM?', 'Toll Collection, Traffic System, Maintenance, Traffic Data Modelling', 'OMM mengintegrasikan transaksi, lalu lintas, pemeliharaan, dan pemodelan data.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q02', 'd3-4', 'Ada berapa aspek dalam Standar Pelayanan Minimal jalan tol?', 'Delapan aspek', 'Aspeknya mencakup kondisi jalan, kecepatan, akses, keselamatan, mobilitas, bantuan, lingkungan, dan rest area.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q03', 'd3-4', 'Apa syarat tarif tol dapat disesuaikan secara berkala?', 'Pemenuhan SPM', 'Pemenuhan standar pelayanan minimum merupakan syarat penyesuaian tarif.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q04', 'd3-4', 'Apa perbedaan sistem transaksi terbuka dan tertutup?', 'Terbuka relatif tetap; tertutup dihitung berdasarkan jarak masuk hingga keluar', 'Sistem tertutup menghitung perjalanan berdasarkan titik masuk dan keluar.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q05', 'd3-4', 'Apa tujuan Zero Loss dalam pengelolaan pendapatan tol?', 'Seluruh pendapatan yang menjadi hak perusahaan terkumpul dan tercatat benar', 'Zero Loss merupakan salah satu kriteria pengelolaan penerimaan tol.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q06', 'd3-4', 'Apa dampak utama kendaraan ODOL pada jalan tol?', 'Meningkatkan risiko kecelakaan dan mempercepat kerusakan jalan', 'ODOL berarti Over Dimension Over Loading.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q07', 'd3-4', 'Apa perbedaan preservasi dan maintenance?', 'Preservasi mencegah penurunan kondisi; maintenance merawat atau memulihkan standar', 'Keduanya berkaitan, tetapi memiliki penekanan tindakan yang berbeda.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q08', 'd3-4', 'Apa pembagian peran OMM dan JMTM dalam pemeliharaan?', 'OMM mengelola dan mengawasi; JMTM mengeksekusi pekerjaan lapangan', 'Pembagian ini menghubungkan tata kelola dengan pelaksanaan fisik.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q09', 'd3-4', 'Apa kepanjangan SISPULTOL?', 'Sistem Pengumpulan Tol', 'SISPULTOL mendukung transaksi dan pengelolaan penerimaan.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q10', 'd3-4', 'Apa contoh kebutuhan pengguna peak traveler?', 'Informasi kondisi jalan yang cepat dan penanganan kepadatan', 'Peak traveler bepergian saat periode mobilitas tinggi.', 'Handbook §4.1; Materi d3-4'),

  ('d3-5-q01', 'd3-5', 'Apa julukan bagi JMTC?', 'The Eye of Tollroad', 'JMTC adalah pusat informasi dan pengendalian lalu lintas terintegrasi.', 'Handbook §5.1; Materi d3-5'),
  ('d3-5-q02', 'd3-5', 'Apa peran utama JMTC?', 'Mengintegrasikan informasi lalu lintas untuk mendukung keputusan dan koordinasi', 'JMTC mengolah data dari berbagai perangkat menjadi gambaran kondisi aktual.', 'Handbook §5.1; Materi d3-5'),
  ('d3-5-q03', 'd3-5', 'Apa contoh kemampuan AI pada CCTV jalan tol?', 'Mendeteksi insiden, kemacetan, kendaraan, plat nomor, dan lubang', 'AI memberi tanda awal untuk diverifikasi petugas sebelum tindakan.', 'Handbook §5.2; Materi d3-5'),
  ('d3-5-q04', 'd3-5', 'Apa urutan alur data operasional sampai menjadi informasi pengguna?', 'Input lapangan, pemrosesan di JMTC, lalu informasi melalui Travoy', 'Nilai data muncul ketika hasil pemrosesan sampai kepada pengguna.', 'Handbook §5.3; Materi d3-5'),
  ('d3-5-q05', 'd3-5', 'Apa kepanjangan ATIS?', 'Advanced Traveler Information System', 'ATIS menyampaikan informasi perjalanan relevan melalui data lalu lintas terintegrasi.', 'Handbook §5.3; Materi d3-5'),
  ('d3-5-q06', 'd3-5', 'Apa fungsi aplikasi Travoy?', 'Menyediakan informasi perjalanan dan layanan digital bagi pengguna', 'Travoy juga menjadi dasar layanan seperti Travoy Go dan Travoy Rest.', 'Handbook §5.4; Materi d3-5'),
  ('d3-5-q07', 'd3-5', 'Apa prinsip One Call Center 133?', 'Layanan prima, percakapan terekam, informasi akurat, dan omnichannel', 'Prinsip ini mendukung layanan komunikasi langsung kepada pengguna.', 'Handbook §5.4; Materi d3-5'),
  ('d3-5-q08', 'd3-5', 'Apa yang dilakukan AI setelah mendeteksi potensi insiden?', 'Memberi tanda awal agar petugas memverifikasi dan menentukan tindakan', 'AI mendukung petugas; bukan menggantikan verifikasi dan keputusan operasional.', 'Handbook §5.2; Materi d3-5'),
  ('d3-5-q09', 'd3-5', 'Apa fungsi DMS di jalan tol?', 'Menampilkan informasi lalu lintas dan peringatan secara langsung', 'Dynamic Message Sign menyampaikan informasi kepada pengguna di jalan.', 'Handbook §4.4; Materi d3-5'),
  ('d3-5-q10', 'd3-5', 'Apa yang dapat dilakukan layanan Derek Online?', 'Memungkinkan pengguna memesan layanan derek melalui kanal digital', 'Derek Online termasuk kanal layanan digital bagi pengguna jalan.', 'Handbook §5.4; Materi d3-5'),

  ('d3-6-q01', 'd3-6', 'Apa tujuan utama JMTM?', 'Menjaga aset jalan tol laik fungsi, aman, nyaman, dan memenuhi SPM', 'JMTM menyediakan layanan preservasi dan pemeliharaan infrastruktur.', 'Handbook §4.5; Materi d3-6'),
  ('d3-6-q02', 'd3-6', 'Berapa perkiraan panjang jalan yang dikelola JMTM untuk preservasi?', 'Sekitar 1.285 km', 'Catatan menyebut cakupan tersebut sekitar 42 persen jalan tol grup.', 'Handbook §4.5; Materi d3-6'),
  ('d3-6-q03', 'd3-6', 'Apa salah satu sasaran kondisi jalan dalam SPM yang dijaga JMTM?', 'Zero pothole', 'JMTM menjaga kondisi jalan, termasuk kekesatan dan target bebas lubang.', 'Handbook §4.5; Materi d3-6'),
  ('d3-6-q04', 'd3-6', 'Apa yang dimaksud window time dalam pekerjaan preservasi?', 'Waktu kerja terbatas agar pekerjaan tidak terlalu mengganggu lalu lintas', 'Pekerjaan jalan tol perlu mempertimbangkan kelancaran perjalanan pengguna.', 'Handbook §4.5; Materi d3-6'),
  ('d3-6-q05', 'd3-6', 'Apa urutan awal proses asset management JMTM?', 'Inventarisasi aset, inspeksi aset, lalu perencanaan program', 'Proses dimulai dengan mengetahui aset dan kondisinya sebelum merencanakan pekerjaan.', 'Handbook §4.5; Materi d3-6'),
  ('d3-6-q06', 'd3-6', 'Apa yang terjadi setelah Provisional Hand Over (PHO)?', 'Pemilik mulai memakai hasil pekerjaan dan masa pemeliharaan kontraktor berjalan', 'Kontraktor tetap wajib memperbaiki cacat selama masa pemeliharaan.', 'Handbook §4.5; Materi d3-6'),
  ('d3-6-q07', 'd3-6', 'Apa fungsi Final Hand Over (FHO)?', 'Menutup kewajiban pemeliharaan setelah masa pemeliharaan selesai', 'FHO menutup rangkaian serah terima pekerjaan kontraktor.', 'Handbook §4.5; Materi d3-6'),
  ('d3-6-q08', 'd3-6', 'Apa fungsi ICARO?', 'Sistem manajemen aset berbasis web untuk perencanaan pemeliharaan', 'ICARO termasuk teknologi yang digunakan dalam pengelolaan aset dan pemeliharaan.', 'Handbook §5.5; Materi d3-6'),
  ('d3-6-q09', 'd3-6', 'Apa fungsi Travoy Patch?', 'Material tambal lubang siap pakai tanpa pemanasan', 'Materi menyebut Travoy Patch dapat digunakan saat hujan.', 'Handbook §5.5; Materi d3-6'),
  ('d3-6-q10', 'd3-6', 'Apa tantangan preservasi yang berkaitan dengan beban kendaraan?', 'Kendaraan ODOL yang mempercepat kerusakan dan meningkatkan risiko', 'ODOL menjadi tantangan bagi kondisi aset dan keselamatan jalan.', 'Handbook §4.5; Materi d3-6'),

  ('d4-1-q01', 'd4-1', 'Apa tiga pesan utama Direktur Keuangan dan Manajemen Risiko bagi trainee?', 'Terus belajar dan bekerja sama, think like an owner, jaga integritas dan proses', 'Pesan tersebut menggabungkan pembelajaran, perspektif menyeluruh, dan integritas.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q02', 'd4-1', 'Apa arti think like an owner?', 'Memahami perusahaan secara menyeluruh, bukan hanya tugas sendiri', 'Perspektif pemilik mendorong trainee memahami hubungan lintas fungsi.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q03', 'd4-1', 'Bagaimana pergeseran cara pandang terhadap manajemen risiko?', 'Dari beban bisnis menjadi bagian strategi dan penciptaan nilai', 'Manajemen risiko membantu keputusan lebih tepat dan menemukan peluang.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q04', 'd4-1', 'Apa manfaat manajemen risiko selain mencegah kerugian?', 'Membantu keputusan yang lebih tepat dan menemukan peluang', 'Risiko perlu dipertimbangkan sebagai bagian dari penciptaan nilai.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q05', 'd4-1', 'Di perusahaan mana karier Pak Sigit dimulai pada 1997?', 'BNI', 'Catatan profil menyebut perjalanan karier dimulai di BNI pada 1997.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q06', 'd4-1', 'Apa prioritas bagi trainee dalam menghadapi tugas dan tantangan?', 'Terus belajar, bekerja sama, dan menjaga integritas', 'Pesan sesi menekankan pengembangan diri dan perilaku profesional.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q07', 'd4-1', 'Mengapa trainee perlu memahami perusahaan secara menyeluruh?', 'Agar keputusan dan kontribusi selaras dengan tujuan perusahaan', 'Berpikir seperti pemilik berarti melihat di luar tugas individu.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q08', 'd4-1', 'Apa yang perlu dijaga dalam menjalankan pekerjaan menurut pesan sesi?', 'Integritas dan kepatuhan pada proses', 'Integritas dan proses disebut sebagai pesan khusus kepada trainee.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q09', 'd4-1', 'Apa tujuan manajemen risiko yang menjadi bagian strategi?', 'Meningkatkan kualitas keputusan dan membantu penciptaan nilai', 'Manajemen risiko bukan hanya fungsi untuk menghindari kerugian.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q10', 'd4-1', 'Apa sikap yang dianjurkan terhadap pembelajaran dan kolaborasi?', 'Terus belajar dan bekerja sama', 'Keduanya menjadi bagian dari tiga pesan bagi trainee.', 'Handbook §7.1; Materi d4-1'),

  ('d4-2-q01', 'd4-2', 'Apa definisi risiko yang digunakan dalam materi RQHSE?', 'Ketidakpastian yang dapat memengaruhi pencapaian tujuan perusahaan', 'Risiko disebut uncertainty that matters dan perlu diprioritaskan.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q02', 'd4-2', 'Apa arti risk appetite?', 'Tingkat risiko yang bersedia diambil untuk mencapai tujuan', 'Risk appetite perlu berada dalam batas tolerance dan capacity.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q03', 'd4-2', 'Apa arti risk tolerance?', 'Batas penyimpangan risiko yang masih dapat diterima', 'Tolerance menggambarkan tingkat variasi yang masih bisa ditanggung.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q04', 'd4-2', 'Apa arti risk capacity?', 'Kemampuan maksimum menanggung risiko tanpa mengancam keberlangsungan bisnis', 'Capacity adalah batas tertinggi daya tahan perusahaan terhadap risiko.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q05', 'd4-2', 'Bagaimana hubungan appetite, tolerance, dan capacity?', 'Appetite berada dalam tolerance, dan tolerance berada dalam capacity', 'Ketiga batas harus selaras agar risiko tetap dapat ditanggung.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q06', 'd4-2', 'Siapa yang bertanggung jawab sebagai risk owner?', 'Setiap tingkat organisasi hingga individu', 'Risiko merupakan tanggung jawab bersama, bukan hanya departemen risiko.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q07', 'd4-2', 'Apa urutan siklus disaster management?', 'Mitigation, Preparedness, Response, Recovery', 'Siklus tersebut berulang setelah tahap pemulihan.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q08', 'd4-2', 'Apa kepanjangan ICOFR?', 'Internal Control over Financial Reporting', 'ICOFR bertujuan menjaga keandalan pelaporan keuangan.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q09', 'd4-2', 'Apa arti SIAP sebagai pengingat budaya keselamatan?', 'Sadar, Ingatkan, Panggil', 'SIAP merangkum tindakan sederhana untuk meningkatkan kesadaran keselamatan.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q10', 'd4-2', 'Apa contoh unsur budaya sadar risiko?', 'Keputusan berbasis risiko dan komunikasi terbuka', 'Budaya juga memerlukan tone at the top serta kesadaran dini dan pencegahan.', 'Handbook §7.4; Materi d4-2'),

  ('d4-3-q01', 'd4-3', 'Apa peran Human Capital dalam transformasi perusahaan?', 'Menjadi enabler transformasi, bukan hanya fungsi administrasi', 'HC menyelaraskan kompetensi, talenta, mobilitas, karier, layanan, dan engagement.', 'Handbook §8.2; Materi d4-3'),
  ('d4-3-q02', 'd4-3', 'Apa yang dimaksud Be Proactive?', 'Memilih respons sendiri dan fokus pada circle of influence', 'Kebiasaan ini mengarahkan energi pada hal yang dapat dipengaruhi.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q03', 'd4-3', 'Apa makna Begin with the End in Mind?', 'Menentukan tujuan lebih dulu lalu menyusun tindakan untuk mencapainya', 'Tujuan jangka panjang diturunkan menjadi target dan tindakan harian.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q04', 'd4-3', 'Apa inti Put First Things First?', 'Mendahulukan hal penting daripada hal yang sekadar mendesak', 'Kebiasaan ini menekankan prioritas pada pekerjaan bernilai tinggi.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q05', 'd4-3', 'Apa inti Think Win-Win?', 'Mencari hasil yang adil dan menguntungkan kedua pihak', 'Pendekatan ini mendorong solusi saling menguntungkan.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q06', 'd4-3', 'Apa inti Seek First to Understand, Then to Be Understood?', 'Mendengarkan dan memahami kebutuhan sebelum menyampaikan solusi', 'Pemahaman didahulukan sebelum menawarkan pendapat atau tindakan.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q07', 'd4-3', 'Apa arti Synergize?', 'Menggabungkan kekuatan agar menghasilkan hasil yang lebih baik', 'Kolaborasi lintas latar belakang menciptakan nilai tambah.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q08', 'd4-3', 'Apa fokus Sharpen the Saw?', 'Memperbarui diri pada dimensi fisik, mental, sosial-emosional, dan spiritual', 'Kebiasaan ini menekankan pembaruan diri yang seimbang.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q09', 'd4-3', 'Apa tiga tahap pengelompokan The 7 Habits?', 'Private Victory, Public Victory, dan Renewal', 'Tahap ini bergerak dari pengelolaan diri menuju hubungan dan pembaruan.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q10', 'd4-3', 'Bagaimana budaya perusahaan dinilai secara nyata?', 'Melalui perilaku, konsistensi kinerja, kualitas layanan, dan hasil organisasi', 'Budaya terlihat dari perilaku dan dampak yang dirasakan, bukan jumlah sosialisasi.', 'Handbook §2.3; Materi d4-3'),

  ('d4-4-q01', 'd4-4', 'Apa tiga fungsi Customer Experience Management Group?', 'Pengalaman pelanggan, pengelolaan inovasi, dan marketing komersial', 'Ketiga fungsi membentuk lingkup pengelolaan pengalaman dan komersial.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q02', 'd4-4', 'Apa urutan model pengalaman EX hingga TX?', 'EX, CX, BX, MX, TX', 'Urutan bergerak dari pengalaman karyawan menuju pengalaman total.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q03', 'd4-4', 'Apa arti CX dalam model pengalaman?', 'Customer Experience atau pengalaman pengguna jalan tol', 'CX merupakan pengalaman pelanggan dalam interaksi dengan layanan.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q04', 'd4-4', 'Apa tiga aspek yang diukur CX100?', 'Ease, Emotion, dan Effectiveness', 'CX100 mengukur kemudahan, emosi, dan efektivitas pengalaman.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q05', 'd4-4', 'Berapa tahap dalam Customer Journey Map yang disebutkan?', 'Sepuluh tahap', 'Peta perjalanan dimulai dari pre-journey dan berakhir pada post-journey.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q06', 'd4-4', 'Apa tahap pertama Customer Journey Map?', 'Pre-journey', 'Perjalanan pengguna dimulai sebelum memasuki jalan tol.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q07', 'd4-4', 'Apa fokus JMIC?', 'Kompetisi inovasi internal Jasa Marga', 'Inovasi terbaik JMIC dapat melanjutkan ke kompetisi nasional.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q08', 'd4-4', 'Apa fokus TKMPN?', 'Kompetisi mutu dan produktivitas tingkat nasional', 'TKMPN adalah Temu Karya Mutu dan Produktivitas Nasional.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q09', 'd4-4', 'Apa arti EX dalam model pengalaman?', 'Employee Experience atau pengalaman karyawan', 'Pengalaman karyawan menjadi fondasi bagi pengalaman pelanggan.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q10', 'd4-4', 'Apa gagasan inti layanan yang ditekankan kelompok ini?', 'Melayani Sepenuh Hati', 'Gagasan tersebut menjadi landasan transformasi pengalaman.', 'Handbook §6.1; Materi d4-4'),

  ('d4-5-q01', 'd4-5', 'Apa tiga departemen dalam CFI?', 'Strategic Finance and Capital Market, Corporate Banking, Investor Relations', 'CFI mengelola strategi, pendanaan, perbankan, dan hubungan investor.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q02', 'd4-5', 'Apa fungsi utama Investor Relations?', 'Berkomunikasi dengan investor dan pelaku pasar modal', 'Hubungan investor membantu pasar memahami kinerja dan strategi perusahaan.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q03', 'd4-5', 'Apa contoh instrumen pendanaan korporasi yang disebutkan?', 'Obligasi, sukuk, dan Medium Term Notes', 'Instrumen tersebut digunakan pada level korporasi.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q04', 'd4-5', 'Apa fungsi KIK-EBA?', 'Mensekuritisasi aset atau arus kas masa depan menjadi efek untuk investor', 'KIK-EBA adalah Kontrak Investasi Kolektif Efek Beragun Aset.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q05', 'd4-5', 'Apa kepanjangan MTN?', 'Medium Term Notes', 'MTN merupakan salah satu instrumen pendanaan korporasi atau proyek.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q06', 'd4-5', 'Apa contoh sumber pendanaan eksternal yang dibahas?', 'Perbankan dan pasar modal', 'Catatan membagi pendanaan antara perbankan dan pasar modal.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q07', 'd4-5', 'Mengapa sebagian besar utang berada pada anak perusahaan BUJT?', 'Karena jalan tol dibiayai berbasis proyek dan memiliki arus kas sendiri', 'Pendapatan tol masa depan mendukung pembiayaan masing-masing proyek.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q08', 'd4-5', 'Apa salah satu faktor keberhasilan pendanaan menurut sesi?', 'Timing yang tepat sesuai kondisi pasar dan ekonomi', 'Faktor lain mencakup umpan balik investor, komitmen holding, dan dukungan regulator.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q09', 'd4-5', 'Apa instrumen pendanaan berbasis syariah yang disebutkan?', 'Sukuk', 'Sukuk adalah instrumen pendanaan berbasis syariah.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q10', 'd4-5', 'Apa total sumber pendanaan yang dicatat untuk induk dan anak perusahaan?', 'Rp94,760 triliun', 'Angka tersebut merupakan total dari perbankan dan pasar modal pada catatan sesi.', 'Handbook §7.2; Materi d4-5'),

  ('d5-1-q01', 'd5-1', 'Apa empat tantangan utama Human Capital?', 'Agility dan alignment, kapabilitas future-ready, kesiapan talenta, kinerja dan budaya', 'Keempat tantangan menghubungkan organisasi, kompetensi, talenta, dan budaya kerja.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q02', 'd5-1', 'Apa fungsi HC architecture dan employee value proposition?', 'Menetapkan arsitektur Human Capital dan nilai yang ditawarkan kepada karyawan', 'Keduanya menjadi komponen dalam HC Management System.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q03', 'd5-1', 'Berapa bagian dalam Human Capital Management System?', 'Tujuh bagian', 'Sistem mencakup arsitektur/EVP, talent, performance, reward, environment, learning, dan informasi.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q04', 'd5-1', 'Apa fokus talent management system?', 'Mengelola identifikasi, kesiapan, dan pengembangan talenta', 'Manajemen talenta membantu memastikan ketersediaan talenta yang dibutuhkan.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q05', 'd5-1', 'Apa fungsi performance management system?', 'Mengelola kinerja agar selaras dengan sasaran organisasi', 'Pengelolaan kinerja menjadi salah satu komponen sistem HC.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q06', 'd5-1', 'Apa fungsi total reward system?', 'Mengelola penghargaan dan imbalan karyawan secara menyeluruh', 'Total reward adalah salah satu komponen HC Management System.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q07', 'd5-1', 'Apa tujuan talent learning and development?', 'Mengembangkan kompetensi dan kesiapan talenta', 'Pembelajaran talenta dihubungkan dengan kebutuhan strategis organisasi.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q08', 'd5-1', 'Apa tiga peran strategis Jasa Marga dalam mengelola jalan tol?', 'Asset Owner, Asset Manager, dan Service Provider', 'Pembagian peran memisahkan arah strategis, pengelolaan aset, dan layanan.', 'Handbook §1; Materi d5-1'),
  ('d5-1-q09', 'd5-1', 'Apa sasaran strategis terkait keuangan yang disebutkan?', 'Disiplin finansial dan optimalisasi nilai portofolio', 'Sasaran ini mendukung pertumbuhan berkelanjutan dan kualitas layanan.', 'Handbook §1; Materi d5-1'),
  ('d5-1-q10', 'd5-1', 'Apa fungsi Representative Office untuk segmen ruas?', 'Mengelola ruas yang berubah kepemilikan atau pengelolaannya karena regulasi', 'Materi menjelaskan penggunaan pendekatan RO untuk segmen ruas tertentu.', 'Handbook §8.3; Materi d5-1'),

  ('d5-2-q01', 'd5-2', 'Apa tiga komponen penghasilan P1, P2, dan P3?', 'Gaji pokok, tunjangan posisi, dan insentif kinerja', 'Insentif kinerja mempertimbangkan kinerja unit dan individu.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q02', 'd5-2', 'Kapan payroll normalnya dibayarkan menurut catatan sesi?', 'Sekitar tanggal 25 dan paling lambat akhir bulan', 'Angka ini merupakan informasi sesi dan bukan pengganti kebijakan resmi.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q03', 'd5-2', 'Kapan penyesuaian gaji tahunan disebut dilakukan?', '1 April', 'Penyesuaian mengikuti kebijakan perusahaan.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q04', 'd5-2', 'Bagaimana THR untuk masa kerja di bawah satu tahun dijelaskan dalam sesi?', 'Diberikan secara proporsional', 'Catatan juga menyebut besaran dua kali gaji setelah masa kerja minimal satu tahun; cek kebijakan resmi.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q05', 'd5-2', 'Apa empat kategori benefit yang disebutkan?', 'Financial, health and welfare, employee facilities, employee engagement', 'Kategori benefit merupakan bagian dari Employee Value Proposition.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q06', 'd5-2', 'Apa kepanjangan EVP?', 'Employee Value Proposition', 'EVP merangkum nilai dan manfaat yang ditawarkan kepada karyawan.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q07', 'd5-2', 'Apa contoh tujuan klub dan komunitas karyawan?', 'Engagement, work-life balance, networking, dan pengembangan minat', 'Komunitas juga mendukung well-being dan hubungan antarkaryawan.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q08', 'd5-2', 'Apa layanan yang disediakan Rosalia?', 'Dukungan psikologis dan pengelolaan stres', 'Layanan psikolog disebut tersedia on-demand di kantor pusat.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q09', 'd5-2', 'Apa contoh kelompok jenis cuti yang disebut dalam sesi?', 'Cuti tahunan, sakit, melahirkan, keluarga, dan menikah', 'Durasi cuti mengikuti ketentuan internal dan perlu dicek pada kebijakan resmi.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q10', 'd5-2', 'Apa yang perlu dilakukan sebelum menganggap angka benefit sebagai ketentuan resmi?', 'Memeriksa kembali regulasi dan kebijakan internal yang berlaku', 'Handbook menandai sejumlah detail benefit sebagai informasi sesi yang perlu konfirmasi.', 'Handbook §8.4; Materi d5-2'),

  ('d5-3-q01', 'd5-3', 'Apa lima peran utama Procurement and Fixed Asset Group?', 'Kebijakan pengadaan, pemilihan penyedia, data vendor, aset, sarana-prasarana/logistik/inventaris/arsip', 'PFA mencakup pengadaan serta pengelolaan dan pengamanan aset.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q02', 'd5-3', 'Apa urutan proses pengadaan end-to-end?', 'Identifikasi, perencanaan, persiapan, pemilihan, pengendalian kontrak, serah terima dan pembayaran', 'Proses pengadaan terdiri dari enam tahap.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q03', 'd5-3', 'Apa arti Value for Money dalam pengadaan?', 'Nilai terbaik secara keseluruhan, bukan sekadar harga termurah', 'VfM mempertimbangkan hasil dan manfaat terhadap biaya.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q04', 'd5-3', 'Apa tiga unsur Value for Money?', 'Economy, efficiency, dan effectiveness', 'Ketiga unsur menilai nilai yang diperoleh dari pengadaan.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q05', 'd5-3', 'Apa fungsi DRJM?', 'Database terpusat penyedia yang telah diverifikasi', 'DRJM mendukung verifikasi identitas, kualifikasi, seleksi, dan pemantauan kinerja.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q06', 'd5-3', 'Apa kepanjangan RUP?', 'Rencana Umum Pengadaan', 'RUP merencanakan pengadaan agar kebutuhan dan anggaran disiapkan lebih awal.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q07', 'd5-3', 'Apa yang dimaksud tender umum?', 'Kompetisi terbuka bagi penyedia yang memenuhi syarat', 'Tender umum berbeda dari tender terbatas yang hanya melibatkan penyedia berkualifikasi khusus.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q08', 'd5-3', 'Apa prinsip pengadaan yang menekankan keterbukaan dan persaingan?', 'Terbuka dan kompetitif', 'Prinsip lain mencakup efisiensi, efektivitas, keadilan, dan akuntabilitas.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q09', 'd5-3', 'Siapa yang menentukan spesifikasi dan kebutuhan barang atau jasa?', 'Unit kerja pengguna', 'Unit pengguna menetapkan kebutuhan; Procurement menjalankan pemilihan penyedia.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q10', 'd5-3', 'Apa tujuan RUP disusun sebelum pengadaan berlangsung?', 'Mencegah pengadaan mendadak dan memastikan kesiapan anggaran', 'RUP membantu menyelaraskan kebutuhan dengan program kerja dan anggaran.', 'Handbook §9.2; Materi d5-3'),

  ('d5-4-q01', 'd5-4', 'Apa empat departemen Legal and Compliance Group?', 'Litigation, Corporate Legal, Regulation, Governance and Compliance', 'Keempat departemen mencakup litigasi, layanan hukum, regulasi, dan tata kelola.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q02', 'd5-4', 'Apa tugas utama Litigation Department?', 'Mewakili perusahaan dan memberi bantuan hukum dalam perkara', 'Litigation menangani perkara di dalam dan luar pengadilan serta koordinasi hukum.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q03', 'd5-4', 'Apa tugas utama Corporate Legal?', 'Menyusun dan meninjau kontrak, kajian hukum, serta dokumen aksi korporasi', 'Corporate Legal mendukung kebutuhan hukum transaksi dan kegiatan bisnis.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q04', 'd5-4', 'Apa tugas utama Regulation Department?', 'Memantau aturan baru, mengharmonisasi aturan internal, dan mengelola dokumentasi', 'Aturan eksternal dikaji dampaknya, disesuaikan, didokumentasikan, dan disosialisasikan.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q05', 'd5-4', 'Apa kepanjangan WBS?', 'Whistleblowing System', 'WBS merupakan kanal untuk melaporkan dugaan pelanggaran.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q06', 'd5-4', 'Apa kepanjangan SMAP?', 'Sistem Manajemen Anti Penyuapan', 'SMAP dalam materi mengacu pada sistem berbasis ISO 37001.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q07', 'd5-4', 'Apa saja contoh 5 NO’s dalam kebijakan anti-fraud?', 'No Bribery, No Kickback, No Gift, No Luxurious Hospitality, No Fraudulent Financial Statement', 'Prinsip ini menolak suap, kickback, hadiah, jamuan mewah, dan laporan keuangan curang.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q08', 'd5-4', 'Berapa batas waktu pelaporan hadiah yang terpaksa diterima menurut catatan sesi?', 'Maksimal 30 hari kerja', 'Hadiah perlu diamankan, dicatat, dan dilaporkan lewat formulir gratifikasi online.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q09', 'd5-4', 'Apa enam bentuk fraud yang dicatat dalam handbook?', 'Korupsi, manipulasi, kecurangan laporan, penyalahgunaan aset, pembocoran rahasia, dan perbuatan setara', 'Kebijakan berlaku bagi Insan Jasa Marga dan mitra kerja.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q10', 'd5-4', 'Apa peran Regulation setelah aturan eksternal baru terbit?', 'Mengkaji dampak, menyesuaikan aturan internal, mendokumentasikan, dan menyosialisasikan', 'Alur ini menjaga aturan internal selaras dengan perubahan regulasi.', 'Handbook §9.3; Materi d5-4'),
  ('d1-1-q11', 'd1-1', 'Apa tujuan daftar induk proses bisnis?', 'Menjadi inventaris dan rujukan hierarki proses perusahaan', 'Daftar induk proses menyusun proses perusahaan dalam tingkatan yang terstruktur.', 'Handbook §2.6; Materi d1-1'),
  ('d1-1-q12', 'd1-1', 'Apa yang dimaksud dengan nilai Do and Don’t pada MOVE?', 'Panduan perilaku yang dianjurkan dan dihindari untuk tiap nilai', 'Nilai inti diterapkan melalui perilaku konkret dalam pekerjaan.', 'Handbook §2.3; Materi d1-1'),
  ('d1-1-q13', 'd1-1', 'Apa langkah yang menghubungkan standar proses dengan pelaksanaan sehari-hari?', 'Menjabarkan proses, peran, risiko, dan kontrol secara konsisten', 'Standarisasi mencakup alur proses dan pembagian tanggung jawab.', 'Handbook §2.6; Materi d1-1'),
  ('d1-1-q14', 'd1-1', 'Apa perubahan peran infrastruktur dalam konsep infraculture?', 'Infrastruktur juga dinilai melalui kualitas layanan dan pengalaman pengguna', 'Konsep ini memperluas fokus dari aset fisik ke pengalaman.', 'Handbook §2.4; Materi d1-1'),
  ('d1-1-q15', 'd1-1', 'Apa manfaat standarisasi proses bisnis lintas unit?', 'Menciptakan cara kerja yang konsisten, jelas, dan dapat dikendalikan', 'Standarisasi memberi rujukan bersama bagi pelaksanaan proses.', 'Handbook §2.6; Materi d1-1'),

  ('d1-2-q11', 'd1-2', 'Apa kepanjangan JMTC?', 'Jasa Marga Tollroad Command Center', 'JMTC mengintegrasikan informasi dan pemantauan operasional jalan tol.', 'Handbook §5.1; Materi d1-2'),
  ('d1-2-q12', 'd1-2', 'Apa yang ditekankan oleh Connected Ecosystem?', 'Integrasi pihak, data, dan layanan dalam satu ekosistem', 'Konektivitas melibatkan pengguna, perusahaan, mitra, dan teknologi.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q13', 'd1-2', 'Apa peran data dalam visi perusahaan yang data driven?', 'Mendukung keputusan dan layanan berdasarkan informasi yang terukur', 'Data membantu perusahaan beralih dari pemantauan menuju prediksi.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q14', 'd1-2', 'Apa yang dimaksud Safer Journey?', 'Perjalanan yang mengutamakan keselamatan pengguna', 'Safer Journey adalah salah satu prinsip layanan operasional.', 'Handbook §2.5; Materi d1-2'),
  ('d1-2-q15', 'd1-2', 'Apa sasaran utama Predictable Travel?', 'Memberikan perjalanan yang lebih dapat diperkirakan pengguna', 'Informasi dan pengelolaan lalu lintas membantu meningkatkan kepastian perjalanan.', 'Handbook §2.5; Materi d1-2'),

  ('d1-3-q11', 'd1-3', 'Apa kepanjangan TJSL?', 'Tanggung Jawab Sosial dan Lingkungan', 'TJSL merupakan salah satu cakupan keberlanjutan dan fungsi CCO.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q12', 'd1-3', 'Apa yang dilakukan pada tahap amplifying media relation?', 'Memperluas jangkauan pesan melalui kanal yang relevan', 'Amplifying mengikuti perencanaan dan pelaksanaan komunikasi.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q13', 'd1-3', 'Apa yang menjadi perhatian dalam komunikasi pembukaan lahan?', 'Dampak sosial dan hubungan dengan masyarakat terdampak', 'Mitigasi gesekan sosial perlu dipertimbangkan dalam proyek.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q14', 'd1-3', 'Apa tujuan utama protokol korporat?', 'Memastikan tata acara dan hubungan formal berjalan tepat', 'Protocol menjadi bagian dari corporate affairs.', 'Handbook §6.2; Materi d1-3'),
  ('d1-3-q15', 'd1-3', 'Apa yang harus dijaga saat perusahaan berkomunikasi dengan media?', 'Akurasi, konsistensi pesan, dan kepercayaan publik', 'Komunikasi korporat mengendalikan narasi dan mendukung kepercayaan.', 'Handbook §6.2; Materi d1-3'),

  ('d1-4-q11', 'd1-4', 'Apa tujuan corporate performance review?', 'Meninjau kinerja perusahaan terhadap sasaran dan rencana', 'Review menjadi bagian dari penghubung strategi dan eksekusi.', 'Handbook §3.1; Materi d1-4'),
  ('d1-4-q12', 'd1-4', 'Apa yang dikelola dalam portfolio management?', 'Komposisi aset dan investasi agar selaras dengan strategi', 'Pengelolaan portofolio mempertimbangkan arah bisnis dan kinerja.', 'Handbook §3.1; Materi d1-4'),
  ('d1-4-q13', 'd1-4', 'Apa fungsi roadmap perusahaan?', 'Menjabarkan tahapan pencapaian arah strategis dari waktu ke waktu', 'Roadmap mengurutkan fokus perusahaan dalam beberapa fase.', 'Handbook §1; Materi d1-4'),
  ('d1-4-q14', 'd1-4', 'Apa orientasi roadmap pada fase perluasan layanan dan pasar?', 'Mengembangkan layanan dan menjangkau pasar yang lebih luas', 'Fase tersebut menyusul penguatan portofolio.', 'Handbook §1; Materi d1-4'),
  ('d1-4-q15', 'd1-4', 'Bagaimana CPP menjaga strategi tidak berhenti sebagai dokumen?', 'Menghubungkan perencanaan dengan pengelolaan portofolio dan tinjauan kinerja', 'CPP memantau keterkaitan arah dan pelaksanaan.', 'Handbook §3.1; Materi d1-4'),

  ('d2-1-q11', 'd2-1', 'Apa yang menjadi pertimbangan penting dalam menilai kelayakan akuisisi?', 'Kinerja keuangan, kemampuan membayar utang, dan potensi aset', 'Indikator sesi mencakup EBITDA margin, ICR, dan Net Debt/EBITDA.', 'Handbook §3.2; Materi d2-1'),
  ('d2-1-q12', 'd2-1', 'Apa arti mature dalam siklus bisnis jalan tol?', 'Tahap operasi yang lebih stabil setelah masa konstruksi dan payback', 'Pada fase mature, lalu lintas dan arus kas cenderung lebih stabil.', 'Handbook §1; Materi d2-1'),
  ('d2-1-q13', 'd2-1', 'Apa fungsi Perjanjian Pengusahaan Jalan Tol (PPJT)?', 'Mengatur hak dan kewajiban pengusahaan jalan tol', 'PPJT menjadi salah satu acuan konsesi dan kebijakan tarif.', 'Handbook §1; Materi d2-1'),
  ('d2-1-q14', 'd2-1', 'Mengapa pemenuhan SPM relevan bagi penyesuaian tarif?', 'Karena mutu pelayanan minimum merupakan prasyarat penyesuaian', 'Penyesuaian tarif berkala dikaitkan dengan pemenuhan standar layanan.', 'Handbook §1; Materi d2-1'),
  ('d2-1-q15', 'd2-1', 'Apa karakteristik fase payback pada bisnis konsesi?', 'Fase ketika investasi mulai dikembalikan melalui arus kas operasional', 'Siklus bisnis bergerak dari konstruksi menuju payback, lalu mature.', 'Handbook §1; Materi d2-1'),

  ('d2-2-q11', 'd2-2', 'Apa kepanjangan JTT?', 'Jasa Marga Transjawa Tol', 'JTT mengelola kelompok ruas operasional di koridor Trans Jawa.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q12', 'd2-2', 'Apa tujuan buyback dalam penguatan portofolio?', 'Mengambil kembali kepemilikan atau eksposur pada aset investasi', 'Buyback RDPT MIET disebut sebagai salah satu langkah portofolio JTT.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q13', 'd2-2', 'Apa arti BUJT?', 'Badan Usaha Jalan Tol', 'BUJT menjalankan hak pengusahaan dan bertanggung jawab atas konsesi.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q14', 'd2-2', 'Apa yang dibutuhkan agar layanan antarentitas dapat dipantau?', 'Target kinerja dan standar layanan yang disepakati', 'SLA menjadi acuan pengukuran kualitas layanan.', 'Handbook §3.3; Materi d2-2'),
  ('d2-2-q15', 'd2-2', 'Apa alasan ruas yang masih dibangun dibedakan dari portofolio operasi JTT?', 'Karena tanggung jawab dan tahap pengelolaannya berbeda', 'JTT berfokus pada ruas operasional, sedangkan proyek konstruksi ditangani pada tahap pengembangan.', 'Handbook §3.3; Materi d2-2'),

  ('d2-3-q11', 'd2-3', 'Apa kepanjangan KPBU?', 'Kerja Sama Pemerintah dengan Badan Usaha', 'KPBU merupakan salah satu skema kerja sama dan investasi proyek.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q12', 'd2-3', 'Apa yang dikaji dalam aspek teknis pada FS?', 'Kelayakan trase, desain, dan kebutuhan teknis pembangunan', 'FS menilai proyek lintas aspek, termasuk aspek teknis.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q13', 'd2-3', 'Apa kepanjangan AMDAL?', 'Analisis Mengenai Dampak Lingkungan', 'AMDAL mendokumentasikan kajian serta rencana pengelolaan dan pemantauan lingkungan.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q14', 'd2-3', 'Apa kepanjangan KA-ANDAL?', 'Kerangka Acuan Analisis Dampak Lingkungan', 'KA-ANDAL merupakan salah satu bagian rangkaian dokumen AMDAL.', 'Handbook §3.4; Materi d2-3'),
  ('d2-3-q15', 'd2-3', 'Apa yang menjadi dasar penetapan lokasi proyek sebelum pengadaan tanah?', 'Penetapan Lokasi (Penlok)', 'Penlok memberi dasar hukum bagi proses pengadaan tanah.', 'Handbook §3.4; Materi d2-3'),

  ('d2-4-q11', 'd2-4', 'Berapa jumlah rest area yang disebut dikelola JMRB?', '26 lokasi', 'Catatan sesi menyebut 25 dikelola penuh dan satu melalui kerja sama.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q12', 'd2-4', 'Apa maksud pengembangan area di sekitar jalan tol?', 'Mengoptimalkan kawasan dan aset untuk kegiatan bisnis terkait', 'Pengembangan area merupakan salah satu poros JMRB.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q13', 'd2-4', 'Apa contoh layanan utilitas yang dapat dikembangkan JMRB?', 'Pemanfaatan aset untuk jaringan atau layanan utilitas', 'Iklan, utilitas, dan bisnis terkait termasuk poros pendapatan JMRB.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q14', 'd2-4', 'Apa salah satu peran rest area bagi UMKM?', 'Menyediakan ruang usaha dan akses pelanggan bagi pelaku UMKM', 'Materi menekankan alokasi lahan UMKM di rest area.', 'Handbook §3.5; Materi d2-4'),
  ('d2-4-q15', 'd2-4', 'Apa tujuan standar operasional rest area?', 'Menjaga mutu, keselamatan, kebersihan, dan konsistensi layanan', 'Operasional dipantau untuk menjaga standar di berbagai lokasi.', 'Handbook §3.5; Materi d2-4'),

  ('d2-5-q11', 'd2-5', 'Apa kepanjangan NCB?', 'Non-Concession Business Management and Investment Group', 'NCB mengendalikan bisnis non-konsesi dan investasi.', 'Handbook §3.6; Materi d2-5'),
  ('d2-5-q12', 'd2-5', 'Apa contoh kanal digital JMTO bagi pengguna?', 'JMTC, Call Center 14080, Travoy, resi digital, dan derek online', 'Kanal digital mendukung informasi dan layanan pengguna jalan tol.', 'Handbook §3.6; Materi d2-5'),
  ('d2-5-q13', 'd2-5', 'Apa perbedaan asset owner dan service provider?', 'Owner menentukan arah aset; provider menjalankan layanan operasional atau pemeliharaan', 'Pembagian peran memisahkan kepemilikan strategis dari penyediaan layanan.', 'Handbook §1; Materi d2-5'),
  ('d2-5-q14', 'd2-5', 'Apa tujuan membina JMTO dan JMTM melalui NCB?', 'Memperkuat kinerja layanan operasi dan preservasi dalam grup', 'NCB membina lini bisnis pengoperasian dan pemeliharaan.', 'Handbook §3.6; Materi d2-5'),
  ('d2-5-q15', 'd2-5', 'Apa maksud lini bisnis prospektif?', 'Peluang bisnis yang dinilai berpotensi dikembangkan ke depan', 'NCB mengendalikan lini prospektif selain operasi dan preservasi.', 'Handbook §3.6; Materi d2-5'),

  ('d2-6-q11', 'd2-6', 'Apa kepanjangan RSTI?', 'Rencana Strategis Teknologi Informasi', 'RSTI menjabarkan arah TI dari RJPP.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q12', 'd2-6', 'Apa kepanjangan RKAP TI?', 'Rencana Kerja dan Anggaran Perusahaan bidang Teknologi Informasi', 'RKAP TI menerjemahkan strategi TI menjadi rencana dan anggaran tahunan.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q13', 'd2-6', 'Apa peran Service Level Agreement dalam layanan TI?', 'Menetapkan target dan standar layanan yang disepakati', 'SLA digunakan untuk menjaga kualitas layanan TI.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q14', 'd2-6', 'Apa tujuan backup data?', 'Memungkinkan pemulihan data bila terjadi kehilangan atau gangguan', 'Backup menjadi bagian dukungan dan keandalan layanan TI.', 'Handbook §9.1; Materi d2-6'),
  ('d2-6-q15', 'd2-6', 'Apa pembeda umum Waterfall dan Agile?', 'Waterfall berurutan; Agile iteratif dan meninjau hasil per sprint', 'Metode dipilih sesuai kebutuhan dan karakter proyek.', 'Handbook §9.1; Materi d2-6'),

  ('d3-1-q11', 'd3-1', 'Apa fungsi JMLI dalam pengembangan SDM?', 'Mengelola pembelajaran, pengembangan, asesmen, dan program talenta', 'JMLI berperan sebagai learning institute dalam grup.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q12', 'd3-1', 'Apa tujuan asesmen kompetensi?', 'Mengukur kompetensi individu terhadap standar yang dibutuhkan', 'Hasil asesmen membantu menentukan tindak lanjut pengembangan.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q13', 'd3-1', 'Apa contoh program JMLI selain pelatihan?', 'Beasiswa, rekrutmen, Jet Roadster, JM Click, dan program magang', 'Lingkup JMLI lebih luas daripada kelas pembelajaran.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q14', 'd3-1', 'Apa tujuan kurikulum berbasis kompetensi?', 'Memastikan pembelajaran terkait dengan kemampuan yang dibutuhkan peran', 'Kurikulum menghubungkan kebutuhan kompetensi dan program belajar.', 'Handbook §8.1; Materi d3-1'),
  ('d3-1-q15', 'd3-1', 'Apa salah satu Learning Academy di JMLI?', 'Project Development', 'Lima academy mencakup Project, Leadership, Business Support, Technological Innovation, dan Operational Services.', 'Handbook §8.1; Materi d3-1'),

  ('d3-2-q11', 'd3-2', 'Apa contoh teknologi pengelolaan lalu lintas yang disebutkan?', 'DMS, DSC, WIM, iRAP, SLFF, MLFF, RFID, dan AVC', 'Teknologi tersebut mendukung informasi, keselamatan, dan transaksi.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q12', 'd3-2', 'Apa karakteristik peak traveler?', 'Bepergian pada periode puncak dan membutuhkan informasi kepadatan', 'Segmentasi pengguna membantu memahami kebutuhan perjalanan yang berbeda.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q13', 'd3-2', 'Apa karakteristik leisure traveler?', 'Menggunakan jalan tol untuk perjalanan rekreasi atau liburan', 'Leisure traveler merupakan salah satu segmen pengguna jalan.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q14', 'd3-2', 'Apa tujuan pemodelan lalu lintas?', 'Memproyeksikan kebutuhan dan mendukung perencanaan operasi', 'Data lalu lintas dianalisis untuk memperkirakan kondisi dan kebutuhan layanan.', 'Handbook §4.1; Materi d3-2'),
  ('d3-2-q15', 'd3-2', 'Apa kepanjangan ITS?', 'Intelligent Transportation System', 'ITS merupakan teknologi dalam pengelolaan dan pemantauan lalu lintas.', 'Handbook §4.1; Materi d3-2'),

  ('d3-3-q11', 'd3-3', 'Apa yang termasuk transaksi reimbursement?', 'Penggantian biaya pribadi untuk keperluan perusahaan dengan bukti', 'Reimbursement adalah salah satu dari tiga jenis transaksi ATA.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q12', 'd3-3', 'Apa tujuan memeriksa kelengkapan dokumen sebelum pembayaran?', 'Memastikan transaksi memiliki bukti dan otorisasi yang memadai', 'Pemeriksaan dilakukan sebelum proses pembayaran dan perpajakan.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q13', 'd3-3', 'Apa fokus akuntansi pada fase konstruksi konsesi?', 'Pendapatan konstruksi', 'Pencatatan fase konstruksi berbeda dari pendapatan tol pada fase operasi.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q14', 'd3-3', 'Apa fokus akuntansi pada fase operasi konsesi?', 'Pendapatan tol', 'Pendapatan tol menjadi fokus pencatatan ketika jalan beroperasi.', 'Handbook §7.3; Materi d3-3'),
  ('d3-3-q15', 'd3-3', 'Apa contoh kewajiban pajak badan yang dicatat dalam materi?', 'PPh 25 dan PPh 29', 'Materi juga menyebut PPh 21/26, PPh 22, PPh 4(2), PPN, dan PBB.', 'Handbook §7.3; Materi d3-3'),

  ('d3-4-q11', 'd3-4', 'Apa sasaran horizon OMM 2025–2029?', 'Mengoptimalkan portofolio yang ada', 'Roadmap dilanjutkan dengan perluasan penawaran dan aspirasi global.', 'Handbook §1; Materi d3-4'),
  ('d3-4-q12', 'd3-4', 'Apa sasaran horizon OMM 2030–2034?', 'Memperluas penawaran layanan', 'Fase ini mengikuti optimalisasi portofolio yang ada.', 'Handbook §1; Materi d3-4'),
  ('d3-4-q13', 'd3-4', 'Apa sasaran horizon OMM 2035–2040?', 'Infrastructure as a Service global', 'Horizon ini menggambarkan aspirasi jangka panjang Jasa Marga.', 'Handbook §1; Materi d3-4'),
  ('d3-4-q14', 'd3-4', 'Apa tujuan Traffic Data Modelling dalam OMM?', 'Mengolah dan memodelkan data untuk perencanaan operasi', 'Data lalu lintas menjadi masukan bagi pengambilan keputusan operasional.', 'Handbook §4.2; Materi d3-4'),
  ('d3-4-q15', 'd3-4', 'Sebutkan salah satu aspek SPM selain kondisi jalan.', 'Kecepatan, aksesibilitas, keselamatan, mobilitas, bantuan, lingkungan, atau rest area', 'SPM mencakup delapan aspek layanan jalan tol.', 'Handbook §4.2; Materi d3-4'),

  ('d3-5-q11', 'd3-5', 'Apa sumber data yang dapat diintegrasikan di JMTC?', 'CCTV, radar, ITA, dan GPS', 'Beragam sumber lapangan diproses menjadi informasi operasional.', 'Handbook §5.3; Materi d3-5'),
  ('d3-5-q12', 'd3-5', 'Apa fungsi CCTV berbasis AI dalam operasi?', 'Mendeteksi kondisi yang perlu diperiksa dan ditindaklanjuti petugas', 'AI membantu deteksi, sedangkan verifikasi tetap dilakukan petugas.', 'Handbook §5.2; Materi d3-5'),
  ('d3-5-q13', 'd3-5', 'Apa arti omnichannel pada One Call Center?', 'Pengguna dapat mengakses layanan melalui beberapa kanal yang terintegrasi', 'Omnichannel menjaga pengalaman komunikasi tetap konsisten.', 'Handbook §5.4; Materi d3-5'),
  ('d3-5-q14', 'd3-5', 'Apa yang dimaksud Advanced Traveler Information System?', 'Sistem penyedia informasi perjalanan bagi pengguna', 'ATIS menggunakan integrasi data dan informasi operasional.', 'Handbook §5.3; Materi d3-5'),
  ('d3-5-q15', 'd3-5', 'Siapa yang mengambil keputusan operasional setelah alert AI diverifikasi?', 'Petugas atau operator yang berwenang', 'AI mendukung deteksi, bukan menggantikan keputusan petugas.', 'Handbook §5.2; Materi d3-5'),

  ('d3-6-q11', 'd3-6', 'Apa kepanjangan EWS dalam teknologi pemeliharaan?', 'Early Warning System', 'EWS membantu memberi peringatan dini terkait kondisi aset.', 'Handbook §5.5; Materi d3-6'),
  ('d3-6-q12', 'd3-6', 'Apa kegunaan Bridge Inspection Truck?', 'Mendukung inspeksi kondisi jembatan', 'Kendaraan inspeksi termasuk teknologi preservasi yang disebutkan.', 'Handbook §5.5; Materi d3-6'),
  ('d3-6-q13', 'd3-6', 'Apa tujuan inspeksi aset sebelum menyusun program pemeliharaan?', 'Mengetahui kondisi dan kebutuhan penanganan aset', 'Inventarisasi dan inspeksi mendahului perencanaan program.', 'Handbook §4.5; Materi d3-6'),
  ('d3-6-q14', 'd3-6', 'Apa kepanjangan iRAP?', 'International Road Assessment Programme', 'iRAP mendukung penilaian keselamatan jalan.', 'Handbook §5.5; Materi d3-6'),
  ('d3-6-q15', 'd3-6', 'Apa contoh tantangan preservasi yang terkait lingkungan?', 'Iklim dan cuaca', 'Cuaca dapat mempersempit waktu kerja dan mempercepat penurunan kondisi aset.', 'Handbook §4.5; Materi d3-6'),

  ('d4-1-q11', 'd4-1', 'Apa makna integritas dalam pesan kepada trainee?', 'Bersikap jujur dan konsisten mengikuti proses yang benar', 'Integritas disebut sebagai prinsip penting dalam bekerja.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q12', 'd4-1', 'Apa yang dimaksud value creation dalam manajemen risiko?', 'Mengelola ketidakpastian agar keputusan dan hasil bisnis lebih bernilai', 'Manajemen risiko dapat membantu perusahaan menemukan peluang.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q13', 'd4-1', 'Apa sikap yang dianjurkan saat menghadapi tantangan karier?', 'Terus belajar dan membangun kerja sama', 'Pesan sesi menekankan pembelajaran berkelanjutan dan kolaborasi.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q14', 'd4-1', 'Bagaimana think like an owner diterapkan dalam kerja lintas fungsi?', 'Mempertimbangkan dampak keputusan pada tujuan perusahaan secara keseluruhan', 'Perspektif pemilik tidak hanya melihat kepentingan unit sendiri.', 'Handbook §7.1; Materi d4-1'),
  ('d4-1-q15', 'd4-1', 'Apa manfaat memasukkan risiko ke dalam strategi?', 'Membantu mengelola ketidakpastian sebelum keputusan dijalankan', 'Pertimbangan risiko meningkatkan kualitas keputusan dan peluang nilai.', 'Handbook §7.1; Materi d4-1'),

  ('d4-2-q11', 'd4-2', 'Apa cakupan QHSE dalam struktur RQHSE?', 'Quality, Health, Safety, and Environment', 'RQHSE menggabungkan fungsi risiko dengan mutu, kesehatan, keselamatan, dan lingkungan.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q12', 'd4-2', 'Apa yang dimaksud tone at the top?', 'Komitmen dan keteladanan pimpinan dalam membangun budaya risiko', 'Pimpinan berperan membentuk perilaku dan perhatian terhadap risiko.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q13', 'd4-2', 'Apa tujuan tahap preparedness dalam manajemen bencana?', 'Menyiapkan organisasi sebelum bencana terjadi', 'Preparedness berada setelah mitigasi dan sebelum respons.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q14', 'd4-2', 'Apa tujuan tahap recovery dalam manajemen bencana?', 'Memulihkan kegiatan dan kondisi setelah respons darurat', 'Recovery melanjutkan siklus setelah response.', 'Handbook §7.4; Materi d4-2'),
  ('d4-2-q15', 'd4-2', 'Apa prinsip penting dalam balancing risk?', 'Mengambil risiko secara sadar dalam batas yang disepakati', 'Appetite, tolerance, dan capacity digunakan untuk menjaga keseimbangan.', 'Handbook §7.4; Materi d4-2'),

  ('d4-3-q11', 'd4-3', 'Apa yang dimaksud circle of concern?', 'Hal-hal yang menjadi perhatian tetapi tidak selalu dapat dikendalikan', 'Proaktif mendorong fokus pada circle of influence.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q12', 'd4-3', 'Apa fokus Private Victory dalam The 7 Habits?', 'Membangun kemandirian dan pengelolaan diri', 'Private Victory mendahului kebiasaan untuk kemenangan publik.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q13', 'd4-3', 'Apa fokus Public Victory?', 'Membangun hubungan dan kolaborasi yang efektif dengan orang lain', 'Think Win-Win, memahami dahulu, dan sinergi mendukung kemenangan publik.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q14', 'd4-3', 'Apa sikap yang sesuai dengan Seek First to Understand?', 'Mendengarkan secara empatik sebelum memberi tanggapan', 'Kebiasaan ini mendorong pemahaman sebelum berusaha dipahami.', 'Handbook §8.5; Materi d4-3'),
  ('d4-3-q15', 'd4-3', 'Apa tujuan pembaruan diri dalam Sharpen the Saw?', 'Menjaga kemampuan dan keseimbangan diri secara berkelanjutan', 'Renewal membuat seseorang dapat terus berkembang dan berkinerja.', 'Handbook §8.5; Materi d4-3'),

  ('d4-4-q11', 'd4-4', 'Apa arti BX dalam model EX–CX–BX–MX–TX?', 'Brand Experience', 'BX merupakan bagian dari rangkaian pengalaman menuju Total Experience.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q12', 'd4-4', 'Apa arti MX dalam model pengalaman?', 'Market Experience', 'MX mengikuti Brand Experience dalam model yang dijelaskan.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q13', 'd4-4', 'Apa arti TX dalam model pengalaman?', 'Total Experience', 'TX adalah pengalaman total pada ujung rangkaian EX hingga TX.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q14', 'd4-4', 'Apa fungsi Customer Journey Map?', 'Memetakan tahapan dan titik interaksi pengguna dengan layanan', 'Peta perjalanan membantu mengenali kebutuhan dan peluang perbaikan.', 'Handbook §6.1; Materi d4-4'),
  ('d4-4-q15', 'd4-4', 'Apa tujuan innovation management?', 'Mengelola ide dan inovasi agar dapat menghasilkan perbaikan atau nilai', 'Inovasi menjadi salah satu dari tiga fungsi kelompok CX.', 'Handbook §6.1; Materi d4-4'),

  ('d4-5-q11', 'd4-5', 'Apa kepanjangan CFI?', 'Corporate Finance and Investor Relations Group', 'CFI berperan dalam pendanaan dan komunikasi dengan investor.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q12', 'd4-5', 'Apa fungsi Strategic Finance and Capital Market Department?', 'Merencanakan pendanaan strategis dan mengelola akses pasar modal', 'Departemen ini merupakan bagian dari struktur CFI.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q13', 'd4-5', 'Apa yang dimaksud project financing?', 'Pendanaan yang dikaitkan dengan arus kas dan risiko proyek tertentu', 'Pendanaan jalan tol banyak dikelola pada tingkat BUJT atau proyek.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q14', 'd4-5', 'Apa perbedaan sukuk dengan obligasi konvensional secara umum?', 'Sukuk menggunakan struktur dan prinsip pembiayaan syariah', 'Sukuk merupakan salah satu instrumen yang digunakan perusahaan.', 'Handbook §7.2; Materi d4-5'),
  ('d4-5-q15', 'd4-5', 'Apa faktor yang membantu keberhasilan perolehan pendanaan?', 'Kesiapan proyek, timing pasar, komitmen, dan dukungan pemangku kepentingan', 'Faktor keberhasilan tidak hanya ditentukan oleh satu instrumen.', 'Handbook §7.2; Materi d4-5'),

  ('d5-1-q11', 'd5-1', 'Apa kepanjangan EVP dalam arsitektur Human Capital?', 'Employee Value Proposition', 'EVP menjelaskan nilai yang ditawarkan perusahaan kepada karyawan.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q12', 'd5-1', 'Apa fokus talent readiness?', 'Memastikan talenta siap mengisi kebutuhan peran saat ini dan mendatang', 'Kesiapan talenta merupakan salah satu tantangan Human Capital.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q13', 'd5-1', 'Apa arti future-ready capabilities?', 'Kapabilitas yang dibutuhkan untuk menghadapi tuntutan masa depan', 'Pengembangan kompetensi harus selaras dengan perubahan bisnis dan teknologi.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q14', 'd5-1', 'Apa tujuan employee environment system?', 'Mendukung lingkungan kerja yang aman, produktif, dan mendukung keterlibatan', 'Lingkungan kerja merupakan komponen sistem HC.', 'Handbook §8.3; Materi d5-1'),
  ('d5-1-q15', 'd5-1', 'Apa sasaran layanan aman berstandar global?', 'Memberikan perjalanan yang aman dengan mutu layanan berstandar tinggi', 'Sasaran ini merupakan salah satu tujuan strategis perusahaan.', 'Handbook §1; Materi d5-1'),

  ('d5-2-q11', 'd5-2', 'Apa yang dimaksud P1 dalam struktur penghasilan?', 'Gaji pokok', 'Struktur penghasilan sesi membagi komponen menjadi P1, P2, dan P3.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q12', 'd5-2', 'Apa yang dimaksud P2 dalam struktur penghasilan?', 'Tunjangan posisi', 'P2 merupakan komponen posisi dalam struktur penghasilan.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q13', 'd5-2', 'Apa yang dimaksud P3 dalam struktur penghasilan?', 'Insentif kinerja', 'P3 terkait insentif kinerja unit dan individu.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q14', 'd5-2', 'Mengapa informasi benefit perlu diverifikasi sebelum digunakan sebagai rujukan resmi?', 'Karena ketentuan dapat berubah dan harus mengikuti kebijakan yang berlaku', 'Materi menandai sejumlah rincian kompensasi untuk konfirmasi.', 'Handbook §8.4; Materi d5-2'),
  ('d5-2-q15', 'd5-2', 'Apa tujuan layanan well-being karyawan?', 'Mendukung kesejahteraan dan kesehatan karyawan', 'Benefit mencakup health and welfare serta dukungan psikologis.', 'Handbook §8.4; Materi d5-2'),

  ('d5-3-q11', 'd5-3', 'Apa tujuan pemilihan penyedia yang kompetitif?', 'Memperoleh penawaran yang sesuai kebutuhan dengan proses yang adil', 'Persaingan mendukung transparansi, efisiensi, dan Value for Money.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q12', 'd5-3', 'Apa arti economy dalam Value for Money?', 'Memperoleh input dengan biaya yang wajar dan sesuai kualitas', 'Economy dinilai bersama efficiency dan effectiveness.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q13', 'd5-3', 'Apa arti effectiveness dalam Value for Money?', 'Tingkat tercapainya tujuan dan hasil yang dibutuhkan', 'Effectiveness menilai apakah pengadaan memenuhi tujuan.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q14', 'd5-3', 'Apa peran unit pengguna dalam proses pengadaan?', 'Menentukan kebutuhan dan spesifikasi barang atau jasa', 'PFA mengelola proses pemilihan penyedia bersama unit kerja.', 'Handbook §9.2; Materi d5-3'),
  ('d5-3-q15', 'd5-3', 'Apa tujuan pemantauan kinerja vendor?', 'Memastikan penyedia memenuhi kewajiban dan standar kontrak', 'Data vendor mendukung seleksi, evaluasi, dan pemantauan penyedia.', 'Handbook §9.2; Materi d5-3'),

  ('d5-4-q11', 'd5-4', 'Apa tujuan kebijakan anti-fraud?', 'Mencegah, mendeteksi, dan menangani tindakan fraud', 'Kebijakan berlaku untuk Insan Jasa Marga dan mitra kerja.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q12', 'd5-4', 'Apa yang harus dilakukan jika melihat dugaan pelanggaran?', 'Melaporkannya melalui WBS atau kanal resmi yang ditentukan', 'WBS menyediakan kanal pelaporan untuk dugaan pelanggaran.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q13', 'd5-4', 'Apa kepanjangan ISO 37001 dalam konteks SMAP?', 'Standar sistem manajemen anti-penyuapan', 'SMAP Jasa Marga mengacu pada prinsip ISO 37001.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q14', 'd5-4', 'Apa fokus Governance and Compliance?', 'Menjaga tata kelola, kepatuhan, dan pencegahan fraud', 'Fungsi ini menangani WBS, SMAP, dan kebijakan anti-fraud.', 'Handbook §9.3; Materi d5-4'),
  ('d5-4-q15', 'd5-4', 'Apa sikap yang tepat terhadap gratifikasi?', 'Menolak bila memungkinkan, atau mencatat dan melaporkannya sesuai prosedur', 'Pelaporan mengikuti batas waktu dan kanal resmi yang ditentukan.', 'Handbook §9.3; Materi d5-4')
on conflict (id) do update set
  session_id = excluded.session_id,
  question = excluded.question,
  correct_answer = excluded.correct_answer,
  explanation = excluded.explanation,
  source_ref = excluded.source_ref,
  active = true;

create or replace function public.get_quiz_questions(p_session_id text default null)
returns table (
  question_id text,
  session_id text,
  session_title text,
  question text,
  options jsonb,
  source_ref text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id is not null and not exists (
    select 1 from public.quiz_sessions s where s.id = p_session_id
  ) then
    raise exception 'Sesi kuis tidak ditemukan: %', p_session_id;
  end if;

  return query
  with ranked as (
    select q.*,
      row_number() over (partition by q.session_id order by random()) as session_rank
    from public.quiz_questions q
    where q.active
      and (p_session_id is null or q.session_id = p_session_id)
  ),
  picked as (
    select r.*
    from ranked r
    where (p_session_id is null and r.session_rank = 1)
       or (p_session_id is not null and r.session_rank <= 10)
    order by random()
    limit case when p_session_id is null then 25 else 10 end
  )
  select p.id, p.session_id, s.title, p.question,
    (
      select jsonb_agg(shuffled.choice order by random())
      from (
        select choice
        from (
          select p.correct_answer as choice
          union
          select d.answer as choice
          from (
            select distinct_answers.answer
            from (
              select distinct q.correct_answer as answer
              from public.quiz_questions q
              where q.active
                and q.session_id = p.session_id
                and q.id <> p.id
                and q.correct_answer <> p.correct_answer
            ) distinct_answers
            order by random()
            limit 3
          ) d
        ) choices
      ) shuffled
    ) as options,
    p.source_ref
  from picked p
  join public.quiz_sessions s on s.id = p.session_id;
end;
$$;

create or replace function public.check_quiz_answers(p_answers jsonb)
returns table (
  question_id text,
  is_correct boolean,
  correct_answer text,
  explanation text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    raise exception 'Jawaban harus dikirim sebagai array JSON.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_answers) as a(item)
    where jsonb_typeof(a.item) <> 'object'
       or a.item ->> 'question_id' is null
       or a.item ->> 'selected_answer' is null
  ) then
    raise exception 'Setiap jawaban harus memiliki question_id dan selected_answer.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_answers) as a(item)
    where not exists (
      select 1 from public.quiz_questions q
      where q.id = a.item ->> 'question_id' and q.active
    )
  ) then
    raise exception 'Jawaban berisi question_id yang tidak dikenal atau tidak aktif.';
  end if;

  return query
  select q.id,
    lower(btrim(a.item ->> 'selected_answer')) = lower(btrim(q.correct_answer)),
    q.correct_answer,
    q.explanation
  from jsonb_array_elements(p_answers) as a(item)
  join public.quiz_questions q
    on q.id = a.item ->> 'question_id'
   and q.active;
end;
$$;

revoke all on function public.get_quiz_questions(text) from public;
revoke all on function public.check_quiz_answers(jsonb) from public, anon, authenticated;
grant execute on function public.get_quiz_questions(text) to anon, authenticated;

comment on table public.quiz_questions is
  'Question bank for the 25 Jasa Marga Knowledge Hub learning sessions; options are assembled by get_quiz_questions.';

-- Attempt records use a separate password from the JET number. Passwords are
-- stored as bcrypt hashes and all access is through scoped security-definer RPCs.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.quiz_credentials (
  jet_number text primary key,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  jet_number text not null references public.quiz_credentials(jet_number) on delete cascade,
  session_id text references public.quiz_sessions(id) on delete set null,
  session_title text not null,
  correct_count integer not null check (correct_count >= 0),
  total_count integer not null check (total_count > 0),
  score_percent integer not null check (score_percent between 0 and 100),
  details jsonb not null check (jsonb_typeof(details) = 'array'),
  created_at timestamptz not null default now()
);

create index if not exists quiz_attempts_jet_created_idx
  on public.quiz_attempts (jet_number, created_at desc);

alter table public.quiz_credentials enable row level security;
alter table public.quiz_attempts enable row level security;
revoke all on public.quiz_credentials, public.quiz_attempts from public, anon, authenticated;

create or replace function public.save_quiz_attempt(
  p_jet_number text,
  p_password text,
  p_session_id text,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jet text;
  v_hash text;
  v_expected integer;
  v_count integer;
  v_distinct integer;
  v_correct integer;
  v_title text;
  v_details jsonb;
  v_attempt_id uuid;
begin
  v_jet := upper(btrim(coalesce(p_jet_number, '')));
  if v_jet !~ '^[A-Z0-9-]{3,32}$' then
    raise exception 'Nomor JET harus 3–32 karakter (huruf, angka, atau tanda hubung).';
  end if;
  if p_password is null or char_length(p_password) < 10 or octet_length(p_password) > 72 then
    raise exception 'Password riwayat harus 10–72 karakter.';
  end if;
  if p_session_id is not null and not exists (
    select 1 from public.quiz_sessions s where s.id = p_session_id
  ) then
    raise exception 'Sesi quiz tidak ditemukan.';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    raise exception 'Jawaban harus dikirim sebagai array JSON.';
  end if;

  v_expected := case when p_session_id is null then 25 else 10 end;
  if jsonb_array_length(p_answers) <> v_expected or exists (
    select 1
    from jsonb_array_elements(p_answers) as a(item)
    where jsonb_typeof(a.item) <> 'object'
       or a.item ->> 'question_id' is null
       or a.item ->> 'selected_answer' is null
  ) then
    raise exception 'Jumlah atau format jawaban quiz tidak valid.';
  end if;

  select count(*), count(distinct a.item ->> 'question_id')
    into v_count, v_distinct
  from jsonb_array_elements(p_answers) as a(item);
  if v_count <> v_expected or v_distinct <> v_expected then
    raise exception 'Setiap soal quiz harus dijawab tepat satu kali.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_answers) as a(item)
    left join public.quiz_questions q
      on q.id = a.item ->> 'question_id'
    where q.id is null
       or not q.active
       or (p_session_id is not null and q.session_id <> p_session_id)
  ) then
    raise exception 'Jawaban berisi soal yang tidak aktif atau bukan bagian sesi ini.';
  end if;
  if p_session_id is null and (
    select count(distinct q.session_id)
    from jsonb_array_elements(p_answers) as a(item)
    join public.quiz_questions q on q.id = a.item ->> 'question_id'
  ) <> 25 then
    raise exception 'Quiz keseluruhan harus berisi satu soal dari setiap sesi.';
  end if;

  insert into public.quiz_credentials (jet_number, password_hash)
  values (v_jet, crypt(p_password, gen_salt('bf', 12)))
  on conflict (jet_number) do nothing;

  select c.password_hash into v_hash
  from public.quiz_credentials c
  where c.jet_number = v_jet
  for update;
  if v_hash is null or crypt(p_password, v_hash) is distinct from v_hash then
    raise exception 'Nomor JET atau password riwayat tidak cocok.';
  end if;

  v_title := case
    when p_session_id is null then 'Semua sesi'
    else (select s.title from public.quiz_sessions s where s.id = p_session_id)
  end;
  with submitted as (
    select a.item ->> 'question_id' as question_id,
           a.item ->> 'selected_answer' as selected_answer
    from jsonb_array_elements(p_answers) as a(item)
  ),
  graded as (
    select q.id, q.question, q.correct_answer, q.explanation,
           submitted.selected_answer,
           lower(btrim(submitted.selected_answer)) = lower(btrim(q.correct_answer)) as is_correct
    from submitted
    join public.quiz_questions q on q.id = submitted.question_id
  )
  select (count(*) filter (where g.is_correct))::integer,
         jsonb_agg(jsonb_build_object(
           'question_id', g.id,
           'question', g.question,
           'selected_answer', g.selected_answer,
           'correct_answer', g.correct_answer,
           'is_correct', g.is_correct,
           'explanation', g.explanation
         ) order by g.id)
    into v_correct, v_details
  from graded g;

  insert into public.quiz_attempts (
    jet_number, session_id, session_title, correct_count, total_count,
    score_percent, details
  )
  values (
    v_jet, p_session_id, v_title, v_correct, v_expected,
    round(v_correct * 100.0 / v_expected)::integer, v_details
  )
  returning id into v_attempt_id;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'session_title', v_title,
    'correct_count', v_correct,
    'total_count', v_expected,
    'score_percent', round(v_correct * 100.0 / v_expected)::integer,
    'details', v_details
  );
end;
$$;

create or replace function public.get_quiz_results(
  p_jet_number text,
  p_password text
)
returns table (
  id uuid,
  session_title text,
  correct_count integer,
  total_count integer,
  score_percent integer,
  details jsonb,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jet text;
  v_hash text;
begin
  v_jet := upper(btrim(coalesce(p_jet_number, '')));
  if v_jet !~ '^[A-Z0-9-]{3,32}$' or p_password is null
     or char_length(p_password) < 10 or octet_length(p_password) > 72 then
    raise exception 'Nomor JET atau password riwayat tidak cocok.';
  end if;
  select c.password_hash into v_hash
  from public.quiz_credentials c
  where c.jet_number = v_jet;
  if v_hash is null or crypt(p_password, v_hash) is distinct from v_hash then
    raise exception 'Nomor JET atau password riwayat tidak cocok.';
  end if;

  return query
  select a.id, a.session_title, a.correct_count, a.total_count,
         a.score_percent, a.details, a.created_at
  from public.quiz_attempts a
  where a.jet_number = v_jet
  order by a.created_at desc, a.id desc;
end;
$$;

create or replace function public.list_quiz_editor_questions(p_session_id text)
returns table (
  id text,
  session_id text,
  question text,
  correct_answer text,
  explanation text,
  source_ref text,
  active boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id is null or not exists (
    select 1 from public.quiz_sessions s where s.id = p_session_id
  ) then
    raise exception 'Pilih sesi quiz yang valid.';
  end if;
  return query
  select q.id, q.session_id, q.question, q.correct_answer,
         q.explanation, q.source_ref, q.active
  from public.quiz_questions q
  where q.session_id = p_session_id
  order by q.created_at, q.id;
end;
$$;

create or replace function public.save_quiz_question(
  p_id text,
  p_session_id text,
  p_question text,
  p_correct_answer text,
  p_explanation text,
  p_source_ref text,
  p_active boolean
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id text;
  v_session text := btrim(coalesce(p_session_id, ''));
  v_old_session text;
  v_old_active boolean;
  v_active_count integer;
  v_answer_count integer;
begin
  -- Serialize edits so concurrent writes cannot bypass the per-session minimums.
  perform pg_advisory_xact_lock(73510428);
  if not exists (select 1 from public.quiz_sessions s where s.id = v_session) then
    raise exception 'Pilih sesi quiz yang valid.';
  end if;
  if p_question is null or char_length(btrim(p_question)) not between 10 and 600
     or p_correct_answer is null or char_length(btrim(p_correct_answer)) not between 1 and 500
     or p_explanation is null or char_length(btrim(p_explanation)) not between 1 and 2000
     or p_source_ref is null or char_length(btrim(p_source_ref)) not between 1 and 300 then
    raise exception 'Pertanyaan, jawaban, penjelasan, atau referensi tidak valid.';
  end if;

  if p_id is null or btrim(p_id) = '' then
    v_id := v_session || '-q-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    insert into public.quiz_questions (
      id, session_id, question, correct_answer, explanation, source_ref, active
    ) values (
      v_id, v_session, btrim(p_question), btrim(p_correct_answer),
      btrim(p_explanation), btrim(p_source_ref), coalesce(p_active, true)
    );
    return v_id;
  end if;

  select q.session_id, q.active into v_old_session, v_old_active
  from public.quiz_questions q
  where q.id = p_id
  for update;
  if not found then
    raise exception 'Soal tidak ditemukan.';
  end if;
  update public.quiz_questions
  set session_id = v_session,
      question = btrim(p_question),
      correct_answer = btrim(p_correct_answer),
      explanation = btrim(p_explanation),
      source_ref = btrim(p_source_ref),
      active = coalesce(p_active, true)
  where id = p_id;
  v_id := p_id;

  if v_old_active then
    select count(*), count(distinct q.correct_answer)
      into v_active_count, v_answer_count
    from public.quiz_questions q
    where q.session_id = v_old_session and q.active;
    if v_active_count < 10 or v_answer_count < 4 then
      raise exception 'Setiap sesi harus menyisakan 10 soal aktif dan 4 jawaban benar yang berbeda.';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_quiz_question(p_id text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session text;
  v_active boolean;
  v_active_count integer;
  v_answer_count integer;
begin
  -- Use the same lock as save_quiz_question to preserve the question minimums.
  perform pg_advisory_xact_lock(73510428);
  select q.session_id, q.active into v_session, v_active
  from public.quiz_questions q
  where q.id = p_id
  for update;
  if not found then
    raise exception 'Soal tidak ditemukan.';
  end if;
  delete from public.quiz_questions where id = p_id;
  if v_active then
    select count(*), count(distinct q.correct_answer)
      into v_active_count, v_answer_count
    from public.quiz_questions q
    where q.session_id = v_session and q.active;
    if v_active_count < 10 or v_answer_count < 4 then
      raise exception 'Setiap sesi harus menyisakan 10 soal aktif dan 4 jawaban benar yang berbeda.';
    end if;
  end if;
  return true;
end;
$$;

revoke all on function public.save_quiz_attempt(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.get_quiz_results(text, text) from public, anon, authenticated;
revoke all on function public.list_quiz_editor_questions(text) from public, anon, authenticated;
revoke all on function public.save_quiz_question(text, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.delete_quiz_question(text) from public, anon, authenticated;
grant execute on function public.save_quiz_attempt(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.get_quiz_results(text, text) to anon, authenticated;
grant execute on function public.list_quiz_editor_questions(text) to anon, authenticated;
grant execute on function public.save_quiz_question(text, text, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.delete_quiz_question(text) to anon, authenticated;

notify pgrst, 'reload schema';
