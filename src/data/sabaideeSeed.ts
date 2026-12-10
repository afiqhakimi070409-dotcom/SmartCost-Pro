/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  BahanMentah,
  BuruhLangsung,
  KonfigurasiSistem,
  OverheadTetap,
  StoreComparisonConfig,
} from "../types";
import type { TemplatPerniagaan } from "./defaultTemplates";

export const SABAIDEE_SEED_USER = {
  id: "usr_sabaidee_siah",
  username: "Sabaidee Siah",
  fullName: "Shamshiah bt Samsul Hak",
  companyName: "Sabaidee Siah",
  role: "admin" as const,
  dbKey: "pengekosan_company_db_sabaidee_siah",
};

export const SABAIDEE_PRIMARY_PRODUCT_ID = "sabaidee-mee-celup";
export const SABAIDEE_SEED_TIMESTAMP = "2025-01-01T00:00:00.000Z";

export const SABAIDEE_BAHAN_MENTAH: BahanMentah[] = [
  {
    id: "bm-sabaidee-1",
    nama: "Mee Kuning",
    unit: "90g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.35,
    hargaUnit: "90g",
    sebenarUnit: "90g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.32,
    sebenarHargaUnit: "90g",
  },
  {
    id: "bm-sabaidee-14",
    nama: "Kuey Teow",
    unit: "90g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.35,
    hargaUnit: "90g",
    sebenarUnit: "90g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.32,
    sebenarHargaUnit: "90g",
  },
  {
    id: "bm-sabaidee-15",
    nama: "Bihun",
    unit: "90g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.68,
    hargaUnit: "90g",
    sebenarUnit: "90g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.62,
    sebenarHargaUnit: "90g",
  },
  {
    id: "bm-sabaidee-2",
    nama: "Dada Ayam Tanpa Tulang",
    unit: "60g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.9,
    hargaUnit: "60g",
    sebenarUnit: "60g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.96,
    sebenarHargaUnit: "60g",
  },
  {
    id: "bm-sabaidee-3",
    nama: "Bebola Ayam",
    unit: "2.5 biji (~50g)",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.85,
    hargaUnit: "2.5 biji (~50g)",
    sebenarUnit: "2.5 biji (~50g)",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.78,
    sebenarHargaUnit: "2.5 biji (~50g)",
  },
  {
    id: "bm-sabaidee-16",
    nama: "Bebola Daging",
    unit: "2.5 biji (~50g)",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 1.0,
    hargaUnit: "2.5 biji (~50g)",
    sebenarUnit: "2.5 biji (~50g)",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.92,
    sebenarHargaUnit: "2.5 biji (~50g)",
  },
  {
    id: "bm-sabaidee-4",
    nama: "Kangkung",
    unit: "35g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.25,
    hargaUnit: "35g",
    sebenarUnit: "35g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.2,
    sebenarHargaUnit: "35g",
  },
  {
    id: "bm-sabaidee-17",
    nama: "Taugeh",
    unit: "35g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.12,
    hargaUnit: "35g",
    sebenarUnit: "35g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.09,
    sebenarHargaUnit: "35g",
  },
  {
    id: "bm-sabaidee-5",
    nama: "Kacang Tanah Tumbuk",
    unit: "7.5g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.1,
    hargaUnit: "7.5g",
    sebenarUnit: "7.5g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.07,
    sebenarHargaUnit: "7.5g",
  },
  {
    id: "bm-sabaidee-6",
    nama: "Bawang Putih",
    unit: "5g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.05,
    hargaUnit: "5g",
    sebenarUnit: "5g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.03,
    sebenarHargaUnit: "5g",
  },
  {
    id: "bm-sabaidee-7",
    nama: "Serbuk Cili",
    unit: "2.5g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.12,
    hargaUnit: "2.5g",
    sebenarUnit: "2.5g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.15,
    sebenarHargaUnit: "2.5g",
  },
  {
    id: "bm-sabaidee-8",
    nama: "Sos Ikan / Nampla",
    unit: "4ml",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.06,
    hargaUnit: "4ml",
    sebenarUnit: "4ml",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.04,
    sebenarHargaUnit: "4ml",
  },
  {
    id: "bm-sabaidee-9",
    nama: "Gula Pasir",
    unit: "2.5g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.02,
    hargaUnit: "2.5g",
    sebenarUnit: "2.5g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.01,
    sebenarHargaUnit: "2.5g",
  },
  {
    id: "bm-sabaidee-10",
    nama: "Serbuk Perasa",
    unit: "2.5g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.12,
    hargaUnit: "2.5g",
    sebenarUnit: "2.5g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.09,
    sebenarHargaUnit: "2.5g",
  },
  {
    id: "bm-sabaidee-11",
    nama: "Limau Nipis",
    unit: "25g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.1,
    hargaUnit: "25g",
    sebenarUnit: "25g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.12,
    sebenarHargaUnit: "25g",
  },
  {
    id: "bm-sabaidee-12",
    nama: "Daun Bawang",
    unit: "5g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.04,
    hargaUnit: "5g",
    sebenarUnit: "5g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.02,
    sebenarHargaUnit: "5g",
  },
  {
    id: "bm-sabaidee-13",
    nama: "Daun Ketumbar",
    unit: "5g",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.05,
    hargaUnit: "5g",
    sebenarUnit: "5g",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.06,
    sebenarHargaUnit: "5g",
  },
  {
    id: "bm-sabaidee-18",
    nama: "Kuah Sup Daging / Ayam",
    unit: "250ml - 300ml",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.45,
    hargaUnit: "250ml - 300ml",
    sebenarUnit: "250ml - 300ml",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.4,
    sebenarHargaUnit: "250ml - 300ml",
  },
  {
    id: "bm-sabaidee-19",
    nama: "Cili Jeruk",
    unit: "porsi",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 0.07,
    hargaUnit: "porsi",
    sebenarUnit: "porsi",
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 0.05,
    sebenarHargaUnit: "porsi",
  },
];

export const SABAIDEE_BURUH_LANGSUNG: BuruhLangsung[] = [
  {
    id: "bl-1796702783281",
    nama: "Pembantu Dapur",
    stdJamPerUnit: 1,
    stdKadarPerJam: 3.15,
    sebenarJamJumlah: 1,
    sebenarKadarPerJam: 3.15,
  },
];

export const SABAIDEE_OVERHEAD_TETAP: OverheadTetap[] = [
  {
    id: "ot-api-air",
    nama: "api dan air",
    stdKosMingguan: 50,
    sebenarKosJumlah: 50,
  },
];

export function createSabaideeStoreComparison(): StoreComparisonConfig {
  const buildItem = (
    index: number,
    name: string,
    quantityLabel: string,
    econsavePrice: number,
    tfMartPrice: number,
    linkedMaterialId?: string
  ) => ({
    id: `sci-sabaidee-${index}`,
    name,
    quantityLabel,
    multiplier: 1,
    ...(linkedMaterialId ? { linkedMaterialId } : {}),
    prices: {
      "store-econsave": econsavePrice,
      "store-tf-mart": tfMartPrice,
      "store-3": null,
      "store-4": null,
    },
  });

  return {
    pricingMode: "unit_times_qty",
    splitTripExtraTransport: 0,
    updatedAt: SABAIDEE_SEED_TIMESTAMP,
    stores: [
      {
        id: "store-econsave",
        name: "Econsave",
        transportOrDeliveryCost: 0,
      },
      {
        id: "store-tf-mart",
        name: "TF Mart",
        transportOrDeliveryCost: 0,
      },
      {
        id: "store-3",
        name: "Store 3",
        transportOrDeliveryCost: 0,
      },
      {
        id: "store-4",
        name: "Store 4",
        transportOrDeliveryCost: 0,
      },
    ],
    items: [
      buildItem(1, "Mee Kuning", "90g", 0.32, 0.32, "bm-sabaidee-1"),
      buildItem(2, "Kuey Teow", "90g", 0.32, 0.36, "bm-sabaidee-14"),
      buildItem(3, "Bihun", "90g", 0.62, 1.0, "bm-sabaidee-15"),
      buildItem(4, "Dada Ayam Tanpa Tulang", "60g", 0.96, 0.96, "bm-sabaidee-2"),
      buildItem(5, "Bebola Ayam", "2.5 biji (~50g)", 0.88, 0.78, "bm-sabaidee-3"),
      buildItem(6, "Bebola Daging", "2.5 biji (~50g)", 0.92, 0.95, "bm-sabaidee-16"),
      buildItem(7, "Kangkung", "35g", 0.2, 0.2, "bm-sabaidee-4"),
      buildItem(8, "Taugeh", "35g", 0.09, 0.1, "bm-sabaidee-17"),
      buildItem(9, "Kacang Tanah Tumbuk", "7.5g", 0.07, 0.07, "bm-sabaidee-5"),
      buildItem(10, "Bawang Putih", "5g", 0.03, 0.04, "bm-sabaidee-6"),
      buildItem(11, "Serbuk Cili", "2.5g", 0.15, 0.16, "bm-sabaidee-7"),
      buildItem(12, "Sos Ikan / Nampla", "4ml", 0.06, 0.04, "bm-sabaidee-8"),
      buildItem(13, "Gula Pasir", "2.5g", 0.01, 0.01, "bm-sabaidee-9"),
      buildItem(14, "Serbuk Perasa", "2.5g", 0.09, 0.09, "bm-sabaidee-10"),
      buildItem(15, "Limau Nipis", "25g", 0.12, 0.14, "bm-sabaidee-11"),
      buildItem(16, "Daun Bawang", "5g", 0.02, 0.04, "bm-sabaidee-12"),
      buildItem(17, "Daun Ketumbar", "5g", 0.06, 0.06, "bm-sabaidee-13"),
      buildItem(18, "Kuah Sup Daging / Ayam", "250ml - 300ml", 0.4, 0.4, "bm-sabaidee-18"),
      buildItem(19, "Cili Jeruk", "jika berasingan", 0.05, 0.05, "bm-sabaidee-19"),
    ],
  };
}

export function createSabaideeMeeCelupDatabase(
  username: string = SABAIDEE_SEED_USER.username
) {
  const bahanMentah = SABAIDEE_BAHAN_MENTAH.map((m) => ({ ...m }));
  const buruhLangsung = SABAIDEE_BURUH_LANGSUNG.map((b) => ({ ...b }));
  const overheadTetap = SABAIDEE_OVERHEAD_TETAP.map((o) => ({ ...o }));
  const storeComparison = createSabaideeStoreComparison();

  const seedConfig: KonfigurasiSistem = {
    namaSyarikat: SABAIDEE_SEED_USER.companyName,
    namaProduk: "Mee Celup",
    unitProduk: "units",
    unitPengeluaran: "units",
    kuantitiPengeluaranPiawai: 1,
    kuantitiPengeluaranSebenar: 1,
    saizBatchSimulasi: 250,
    hargaJualanStandard: 7,
    hargaJualanSebenar: 7,
    sasaranKuantitiStandard: 250,
    kuantitiSebenarDijual: 250,
    currency: "RM",
    language: "ms",
    theme: "light",
    usernameLogMasuk: username || SABAIDEE_SEED_USER.username,
    kataLaluanLogMasuk: "",
    storeComparison,
  };

  const meeCelupProduct: TemplatPerniagaan = {
    id: SABAIDEE_PRIMARY_PRODUCT_ID,
    namaPerniagaan: SABAIDEE_SEED_USER.companyName,
    namaSyarikat: SABAIDEE_SEED_USER.companyName,
    namaProduk: "Mee Celup",
    konfigurasi: seedConfig,
    bahanMentah,
    buruhLangsung,
    overheadBerubah: [],
    overheadTetap,
  };

  return {
    version: "2.0",
    seedTag: "sabaidee_mee_celup_v2",
    isFallbackSeed: true,
    companyId: SABAIDEE_SEED_USER.dbKey,
    companyName: SABAIDEE_SEED_USER.companyName,
    createdAt: SABAIDEE_SEED_TIMESTAMP,
    updatedAt: SABAIDEE_SEED_TIMESTAMP,
    templates: [meeCelupProduct],
    activeProductId: meeCelupProduct.id,
    config: seedConfig,
    bahanMentah,
    buruhLangsung,
    overheadBerubah: [],
    overheadTetap,
  };
}

export const createSabaideeSchoolEnterpriseDatabase = createSabaideeMeeCelupDatabase;
