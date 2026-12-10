"use client";

// Panduan Leads Chat (menu "Panduan" di sidebar).

export function GuideView() {
  return (
    <div className="card guide-card" style={{ marginTop: 16 }}>
      <div className="card-b guide">
        <h2>Cara kerja</h2>
        <p>
          Extension MS Leads Tracker di Chrome membaca daftar percakapan di
          inbox yang sudah login: <b>ManyChat</b> (WhatsApp),{" "}
          <b>Meta Business Suite</b> (tab Messenger & Instagram), dan <b>OLX</b>{" "}
          (chat pembeli). Tidak ada pesan yang dikirim. Setelah setiap sync,
          datanya dikirim ke halaman ini.
        </p>
        <ul>
          <li>
            <b>Sync Sekarang</b> membuka jendela inbox di Chrome, memilih filter
            channel yang benar, lalu menggulir daftar dari chat terbaru sampai
            batas tanggal yang perlu dilengkapi.
          </li>
          <li>
            <b>Auto-sync</b> berjalan berkala selama Chrome dengan extension
            menyala.
          </li>
          <li>
            <b>Catat otomatis</b>: setiap kali Anda membuka inbox untuk membalas
            chat, percakapan yang terlihat ikut tercatat.
          </li>
        </ul>
        <h2>Definisi lead</h2>
        <p>
          Satu kontak = satu lead per channel, dihitung pada{" "}
          <b>tanggal kontak itu pertama kali chat</b>, bukan tanggal Anda
          mengecek. Jadi angka per hari tetap benar walau dashboard jarang
          dibuka.
        </p>
        <h2>Akurasi tanggal</h2>
        <ul>
          <li>
            <b>Tepat</b>: waktu dibuat dari data sistem (API ManyChat
            &quot;subscribed&quot;, data thread OLX) atau jam yang tampil di
            inbox.
          </li>
          <li>
            <b>Tanggal pasti</b>: inbox hanya menampilkan tanggal/hari; jam
            tidak diketahui tetapi harinya pasti.
          </li>
          <li>
            <b>Perkiraan (±1 hari)</b>: inbox menampilkan waktu relatif kasar
            (mis. &quot;1d&quot;) yang melewati tengah malam. Sync lebih sering
            membuat ini hampir tidak terjadi.
          </li>
        </ul>
        <h2>Kelengkapan data</h2>
        <p>
          Setiap sync mencatat rentang waktu yang sudah dipindai lengkap. Hari
          yang belum lengkap ditandai <b>Sebagian</b> / <b>Belum di-sync</b> di
          rekap harian, dan sync berikutnya otomatis mengisinya. Angka tidak
          pernah diisi tebakan.
        </p>
        <h2>Auto-sync &amp; jangkauan data</h2>
        <ul>
          <li>
            <b>Auto-sync</b> berjalan sendiri di Chrome perangkat utama (default
            tiap 60 menit, 07.00–22.00) selama Chrome menyala dan laptop tidak
            tidur. Statusnya terlihat di kotak kiri bawah.
          </li>
          <li>
            Sync hanya membaca mundur sejauh <b>Jangkauan mundur</b> di
            Pengaturan (default 14 hari, maks. 90). Untuk melihat bulan yang
            lebih lama, pilih periodenya lalu klik <b>Ambil data sejak …</b> di
            banner — jangkauan dinaikkan dan sync berjalan (bisa 10–20 menit).
          </li>
          <li>
            <b>Tanggal lead Instagram &amp; Messenger</b> = waktu chat paling
            awal yang pernah terlihat di inbox. Kontak lama yang chat lagi
            setelah lama diam tercatat di tanggal chat yang terlihat pertama
            kali, karena inbox Meta hanya menampilkan waktu chat terakhir.
            WhatsApp (API ManyChat) memakai tanggal asli.
          </li>
          <li>
            Lead yang baru terbaca lebih dari 36 jam setelah chat-nya (mis.
            lewat <b>Ambil data sejak …</b>) diberi label{" "}
            <b>Perkiraan (chat terakhir)</b>: yang tercatat adalah chat
            terakhir saat itu, jadi chat pertamanya bisa lebih awal, dan kontak
            lama yang masih chat di periode itu ikut terhitung. Angka hari-hari
            seperti ini cenderung sedikit lebih tinggi dari hitungan manual
            &quot;lead baru&quot;.
          </li>
          <li>
            <b>Pengaman dobel.</b> Satu orang dihitung sekali. Catatan yang
            hampir pasti orang yang sama dengan lead lain diberi label{" "}
            <b>Dobel</b> dan tidak dihitung: bacaan layar dari chat yang sudah
            tercatat dengan ID, nomor WA atau username yang sama, atau nama
            lengkap yang sama persis (termasuk Instagram ↔ Messenger) dalam 7
            hari. Nama bawaan seperti &quot;Instagram User&quot; tidak dipakai
            untuk mencocokkan. Bila ternyata orang berbeda, buka lead-nya lalu
            klik <b>Hitung lagi</b>.
          </li>
        </ul>
        <h2>Pindah ke komputer lain</h2>
        <p>
          Data leads dikirim dari <b>satu Chrome saja (perangkat utama)</b>,
          karena setiap kiriman mengganti seluruh data di halaman ini. Untuk
          sekadar melihat data, buka halaman ini dari perangkat mana pun — tidak
          perlu extension.
        </p>
        <ol>
          <li>
            Salin folder extension ke komputer baru, lalu di Chrome buka{" "}
            <code>chrome://extensions</code> → nyalakan <b>Developer mode</b> →{" "}
            <b>Load unpacked</b> → pilih folder itu.
          </li>
          <li>
            Di Chrome tersebut, login <b>ManyChat</b>,{" "}
            <b>Meta Business Suite</b>, dan <b>OLX</b>.
          </li>
          <li>
            Buka halaman ini (login admin). Extension tersambung otomatis, lalu
            klik <b>Jadikan perangkat utama</b> di banner atas — data dari
            website disalin ke Chrome baru.
          </li>
          <li>
            Isi ulang <b>API key ManyChat</b> di Pengaturan (rahasia tidak ikut
            disalin).
          </li>
          <li>
            Di komputer lama, hapus atau matikan extension. Bila lupa, aman:
            kirimannya ditolak dan sync otomatisnya berhenti sendiri.
          </li>
        </ol>
        <h2>Tips</h2>
        <ul>
          <li>
            Isi <b>API key ManyChat</b> agar tanggal lead WhatsApp tepat sampai
            menit dan nomor WA tercatat.
          </li>
          <li>
            Jangan aktifkan &quot;IG via ManyChat&quot; bersamaan dengan
            Instagram (Meta) karena percakapannya sama.
          </li>
          <li>
            Masukkan nama tim internal/vendor di <b>Bukan lead</b> agar tidak
            terhitung.
          </li>
          <li>
            Jika sebuah sumber gagal dibaca, buka{" "}
            <b>Channel & Sync → Tes baca</b>.
          </li>
        </ul>
      </div>
    </div>
  );
}
