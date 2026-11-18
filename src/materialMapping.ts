export type MappingStatus = 'approved' | 'needs_review' | 'unmapped';

export type MaterialMapping = {
  canonicalId: string;
  contractName: string;
  aliases: string[];
  inventoryName: string;
  inventorySheet: string;
  packingListName: string;
  status: MappingStatus;
  reviewNote?: string;
};

export const normalizeMaterialName = (value: unknown) =>
  String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();

export const MATERIAL_MAPPINGS: MaterialMapping[] = [
  { canonicalId: 'AL-1100-FINSTOCK', contractName: '1100 Finstock', aliases: ['1100 Finstock'], inventoryName: '1100 Finstock', inventorySheet: '1100 FIN', packingListName: '1100 Finstock', status: 'approved' },
  { canonicalId: 'AL-3003-BARE', contractName: '3003 Bare', aliases: ['3003 Bare'], inventoryName: '3003 Bare', inventorySheet: '3003 BARE', packingListName: '3003 Bare', status: 'approved' },
  { canonicalId: 'AL-3003-POLY', contractName: '3003 Poly', aliases: ['3003 Poly'], inventoryName: '3003 Poly', inventorySheet: '3003 PAINTED', packingListName: '3003 Poly', status: 'approved' },
  { canonicalId: 'AL-3105-BARE', contractName: '3105 Bare', aliases: ['3105 Bare'], inventoryName: '3105 Bare', inventorySheet: '3105 BARE', packingListName: '3105 Bare', status: 'approved' },
  { canonicalId: 'AL-3105-PAINTED', contractName: '3105 Painted', aliases: ['3105 Painted'], inventoryName: '3105 Painted', inventorySheet: '3105 PAINTED', packingListName: '3105 Painted', status: 'approved' },
  { canonicalId: 'AL-5052-BARE', contractName: '5052 Bare', aliases: ['5052 Bare'], inventoryName: '5052 Bare', inventorySheet: '5052', packingListName: '5052 Bare', status: 'approved' },
  { canonicalId: 'AL-6061-EXTRUSION', contractName: '6061 Extrusion', aliases: ['6061 Extrusion'], inventoryName: '6061 Extrusion', inventorySheet: '6061 EXTRUSION', packingListName: '6061 Extrusion', status: 'approved' },
  { canonicalId: 'AL-6063-NP-MILL', contractName: '6063 Extrusion NP Mill', aliases: ['6063 Extrusion NP Mill', '6063 NP'], inventoryName: '6063 Extrusion NP Mill', inventorySheet: '6063 NP', packingListName: '6063 Extrusion NP Mill', status: 'approved' },
  { canonicalId: 'AL-DIRTY-EXTRUSION', contractName: 'Dirty Extrusion', aliases: ['Dirty Extrusion'], inventoryName: 'Dirty Extrusion', inventorySheet: 'FE EXTRUSION', packingListName: 'Dirty Extrusion', status: 'approved' },
  { canonicalId: 'AL-PAINTED-SIDING', contractName: 'Painted Siding', aliases: ['Painted Siding'], inventoryName: 'Painted Siding', inventorySheet: 'Painted Siding', packingListName: 'Painted Siding', status: 'approved' },
  { canonicalId: 'DRAFT-AL-MLC-BARE', contractName: 'BARE MLC', aliases: ['BARE MLC'], inventoryName: 'MLC', inventorySheet: 'MLC', packingListName: 'BARE MLC', status: 'needs_review', reviewNote: 'Confirm whether BARE MLC means MLC or MLC Dealer Bare.' },
  { canonicalId: 'DRAFT-AL-MLC-PAINTED', contractName: 'PTD MLC', aliases: ['PTD MLC'], inventoryName: 'Painted MLC', inventorySheet: 'MLC Paint', packingListName: 'PTD MLC', status: 'needs_review', reviewNote: 'Confirm whether PTD MLC means Painted MLC or MLC Dealer Painted.' },
  { canonicalId: 'DRAFT-AL-NP-RADIATORS', contractName: 'NEW PRODUCTION RADIATORS', aliases: ['NEW PRODUCTION RADIATORS'], inventoryName: 'NP Cu/Alum Rads', inventorySheet: 'NEW AL CU RAD', packingListName: 'NEW PRODUCTION RADIATORS', status: 'needs_review', reviewNote: 'Confirm radiator type and copper content.' },
  { canonicalId: '', contractName: '380 TURNINGS - CLEAN AND DRY', aliases: ['380 TURNINGS - CLEAN AND DRY'], inventoryName: '', inventorySheet: '', packingListName: '380 TURNINGS - CLEAN AND DRY', status: 'unmapped', reviewNote: 'Alloy 380 is not established as equivalent to Aluminum Tgs 356.' },
  { canonicalId: '', contractName: '6061 CHIPS/TURNINGS - CLEAN AND DRY', aliases: ['6061 CHIPS/TURNINGS - CLEAN AND DRY', '6061 CHIPS', '6061 TURNINGS'], inventoryName: '', inventorySheet: '', packingListName: '6061 CHIPS/TURNINGS - CLEAN AND DRY', status: 'unmapped', reviewNote: 'The candidate detail sheet is inconsistent with the inventory summary and needs business confirmation.' },
];

export function resolveMaterialMapping(value: unknown): MaterialMapping | null {
  const normalized = normalizeMaterialName(value);
  if (!normalized) return null;
  return MATERIAL_MAPPINGS.find((mapping) =>
    [mapping.contractName, mapping.inventoryName, ...mapping.aliases]
      .filter(Boolean)
      .some((candidate) => normalizeMaterialName(candidate) === normalized),
  ) ?? null;
}
