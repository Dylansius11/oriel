export type ArtId =
  | "A01"
  | "A02"
  | "A03"
  | "A04"
  | "A05"
  | "A06"
  | "A07"
  | "A08"
  | "A09"
  | "A10"
  | "A11"
  | "A12"
  | "A13"
  | "A14"
  | "A15"
  | "A16"
  | "A17"
  | "A18";

export interface ArtSpec {
  id: ArtId;
  file: string;
  width: number;
  height: number;
  transparent: boolean;
  defaultAlt: string;
}

export const ART_CATALOG: Record<ArtId, ArtSpec> = {
  A01: {
    id: "A01",
    file: "hero-arm-left.webp",
    width: 760,
    height: 801,
    transparent: true,
    defaultAlt: "Painted Renaissance arm in oxblood silk holding a smartphone",
  },
  A02: {
    id: "A02",
    file: "hero-arm-right.webp",
    width: 1067,
    height: 748,
    transparent: true,
    defaultAlt: "Painted Renaissance arm in cobalt silk releasing a smartphone",
  },
  A03: {
    id: "A03",
    file: "coin-face.webp",
    width: 1191,
    height: 1217,
    transparent: true,
    defaultAlt: "",
  },
  A04: {
    id: "A04",
    file: "coin-edge.webp",
    width: 273,
    height: 1236,
    transparent: true,
    defaultAlt: "",
  },
  A05: {
    id: "A05",
    file: "og-card.webp",
    width: 1536,
    height: 1024,
    transparent: false,
    defaultAlt: "Oriel self-custody credit on Stellar",
  },
  A06: {
    id: "A06",
    file: "landscape-valley.webp",
    width: 1536,
    height: 1024,
    transparent: false,
    defaultAlt: "Classical oil landscape of a river valley and marble colonnade at golden hour",
  },
  A07: {
    id: "A07",
    file: "landscape-coast.webp",
    width: 1536,
    height: 1024,
    transparent: false,
    defaultAlt: "Classical oil landscape of a Mediterranean coast and travertine ruins at dawn",
  },
  A08: {
    id: "A08",
    file: "scholar-tablet.webp",
    width: 1064,
    height: 1592,
    transparent: true,
    defaultAlt: "Painted Roman scholar in laurel band reading a glowing tablet",
  },
  A09: {
    id: "A09",
    file: "obj-signet.webp",
    width: 1053,
    height: 692,
    transparent: true,
    defaultAlt: "Antique gilded signet ring engraved with the Oriel spiral",
  },
  A10: {
    id: "A10",
    file: "obj-key.webp",
    width: 1069,
    height: 1200,
    transparent: true,
    defaultAlt: "Antique gilded Roman key",
  },
  A11: {
    id: "A11",
    file: "obj-scales.webp",
    width: 1180,
    height: 1207,
    transparent: true,
    defaultAlt: "Antique gilded balance scale holding coins and a fund certificate",
  },
  A12: {
    id: "A12",
    file: "obj-seal.webp",
    width: 1231,
    height: 813,
    transparent: true,
    defaultAlt: "Rolled parchment closed with an oxblood wax seal",
  },
  A13: {
    id: "A13",
    file: "coins-capital.webp",
    width: 1038,
    height: 1501,
    transparent: true,
    defaultAlt: "Gold Oriel coins resting on a marble Ionic column capital",
  },
  A14: {
    id: "A14",
    file: "hand-clouds.webp",
    width: 1024,
    height: 1536,
    transparent: false,
    defaultAlt: "Painted hand emerging from clouds offering a wax-sealed scroll",
  },
  A15: {
    id: "A15",
    file: "keystone-hand.webp",
    width: 992,
    height: 1553,
    transparent: true,
    defaultAlt: "Painted hand in oxblood silk lowering a solid gold keystone",
  },
  A16: {
    id: "A16",
    file: "arch-blocks.webp",
    width: 1490,
    height: 1047,
    transparent: true,
    defaultAlt: "Travertine Roman arch awaiting its top keystone",
  },
  A17: {
    id: "A17",
    file: "plate-vault.webp",
    width: 1536,
    height: 1024,
    transparent: false,
    defaultAlt: "Quiet classical treasury interior with arched oriel window at dawn",
  },
  A18: {
    id: "A18",
    file: "bell-jar.webp",
    width: 737,
    height: 1254,
    transparent: true,
    defaultAlt: "Marble column fragment enclosed inside a glass bell jar",
  },
};

export interface ResolvedArtEntry {
  src: string;
  isDraft: boolean;
}

export type ArtManifest = Partial<Record<ArtId, ResolvedArtEntry>>;
