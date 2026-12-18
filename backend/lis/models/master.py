from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Integer, Numeric, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from lis.models.base import Base, pilihan, waktu_sekarang


class Pasien(Base):
    __tablename__ = "pasien"
    __table_args__ = (pilihan("jk", ("L", "P")), Index("idx_pasien_nama", "nama"), Index("idx_pasien_nik", "nik"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    no_rm: Mapped[str] = mapped_column(String(15), unique=True)
    nik: Mapped[str | None] = mapped_column(String(16))
    ihs_number: Mapped[str | None] = mapped_column(String(20))
    nama: Mapped[str] = mapped_column(String(100))
    jk: Mapped[str] = mapped_column(String(1))
    tgl_lahir: Mapped[date] = mapped_column(Date)
    alamat: Mapped[str | None] = mapped_column(String(255))
    no_hp: Mapped[str | None] = mapped_column(String(20))
    updated_at: Mapped[datetime] = waktu_sekarang()
    # Pasien ganda yang sudah digabung: ordernya dipindah ke pasien ini, datanya disimpan untuk jejak audit.
    digabung_ke: Mapped[int | None] = mapped_column(ForeignKey("pasien.id"))


class Dokter(Base):
    __tablename__ = "dokter"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    kode: Mapped[str] = mapped_column(String(20), unique=True)
    nama: Mapped[str] = mapped_column(String(100))
    spesialis: Mapped[str | None] = mapped_column(String(60))
    ihs_practitioner: Mapped[str | None] = mapped_column(String(20))
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class Unit(Base):
    __tablename__ = "unit"
    __table_args__ = (pilihan("tipe", ("RAJAL", "RANAP", "IGD", "MCU", "LUAR")),)
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    kode: Mapped[str] = mapped_column(String(20), unique=True)
    nama: Mapped[str] = mapped_column(String(100))
    tipe: Mapped[str] = mapped_column(String(10))


class Penjamin(Base):
    __tablename__ = "penjamin"
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    kode: Mapped[str] = mapped_column(String(20), unique=True)
    nama: Mapped[str] = mapped_column(String(100))


class LabKategori(Base):
    __tablename__ = "lab_kategori"
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    nama: Mapped[str] = mapped_column(String(60))
    urutan: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")


class SpesimenTipe(Base):
    __tablename__ = "spesimen_tipe"
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    kode: Mapped[str] = mapped_column(String(20), unique=True)
    nama: Mapped[str] = mapped_column(String(60))
    warna_tabung: Mapped[str | None] = mapped_column(String(20))
    volume_ml: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    stabilitas_jam: Mapped[int | None] = mapped_column(SmallInteger)
    snomed_code: Mapped[str | None] = mapped_column(String(20))


TIPE_HASIL = ("NUMERIK", "TEKS", "PILIHAN", "HITUNG")


class LabTest(Base):
    __tablename__ = "lab_test"
    __table_args__ = (pilihan("tipe_hasil", TIPE_HASIL),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    kode: Mapped[str] = mapped_column(String(20), unique=True)
    nama: Mapped[str] = mapped_column(String(100))
    kategori_id: Mapped[int] = mapped_column(ForeignKey("lab_kategori.id"))
    spesimen_tipe_id: Mapped[int | None] = mapped_column(ForeignKey("spesimen_tipe.id"))
    is_panel: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    is_orderable: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    tipe_hasil: Mapped[str] = mapped_column(String(10), default="NUMERIK", server_default="NUMERIK")
    rumus: Mapped[str | None] = mapped_column(String(255))
    pilihan_hasil: Mapped[str | None] = mapped_column(String(255))
    satuan: Mapped[str | None] = mapped_column(String(30))
    desimal: Mapped[int] = mapped_column(SmallInteger, default=1, server_default="1")
    metode: Mapped[str | None] = mapped_column(String(60))
    loinc_code: Mapped[str | None] = mapped_column(String(20))
    tat_menit: Mapped[int | None] = mapped_column(SmallInteger)
    # Mutu input (temuan audit T11): di luar batas mustahil wajib dikonfirmasi; delta check vs hasil sebelumnya.
    batas_mustahil_min: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    batas_mustahil_max: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    delta_persen: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))
    delta_hari: Mapped[int] = mapped_column(SmallInteger, default=7, server_default="7")
    tarif: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, server_default="0")
    urutan_cetak: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")

    kategori: Mapped[LabKategori] = relationship(lazy="joined")
    spesimen_tipe: Mapped[SpesimenTipe | None] = relationship(lazy="joined")


class LabTestPanel(Base):
    __tablename__ = "lab_test_panel"
    panel_id: Mapped[int] = mapped_column(ForeignKey("lab_test.id"), primary_key=True)
    test_id: Mapped[int] = mapped_column(ForeignKey("lab_test.id"), primary_key=True)
    urutan: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")


class NilaiRujukan(Base):
    __tablename__ = "nilai_rujukan"
    __table_args__ = (
        pilihan("jk", ("L", "P", "S")),
        Index("idx_rujukan_lookup", "test_id", "jk", "umur_min_hari", "umur_max_hari"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    test_id: Mapped[int] = mapped_column(ForeignKey("lab_test.id"))
    jk: Mapped[str] = mapped_column(String(1), default="S", server_default="S")
    umur_min_hari: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    umur_max_hari: Mapped[int] = mapped_column(Integer, default=54750, server_default="54750")
    nilai_min: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    nilai_max: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    kritis_min: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    kritis_max: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    teks_rujukan: Mapped[str | None] = mapped_column(String(100))
