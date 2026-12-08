export interface PendingConfirmationItem {
  id: string;
  category:
    | 'GPS_ALIGNMENT'
    | 'LANE_AND_SIDE_CONFIG'
    | 'ACTIVITY_CLASSIFICATION'
    | 'MEASUREMENT_RULES'
    | 'QUALITY_CHECKLISTS'
    | 'PHOTO_STORAGE_AND_THRESHOLDS';
  title: string;
  description: string;
  currentBehavior: string;
  impactedItems: string[];
}

export const BFHL_PENDING_CONFIRMATIONS: PendingConfirmationItem[] = [
  {
    id: 'GPS_ALIGNMENT_FILE',
    category: 'GPS_ALIGNMENT',
    title: 'BFHL NH-12 Chainage-to-GPS Alignment File',
    description:
      'Chainage-to-latitude/longitude alignment JSON or GeoJSON for Baharampore–Farakka Section (KM 191.700 to KM 292.300) has not yet been provided.',
    currentBehavior:
      'Live camera photos capture real device GPS coordinates, accuracy, and timestamp, and are stored with status PENDING_ALIGNMENT (never falsely marked GPS-verified). Configure BFHL_ALIGNMENT_FILE_PATH once available.',
    impactedItems: ['Photo GPS verification against chainage'],
  },
  {
    id: 'GPS_THRESHOLDS',
    category: 'PHOTO_STORAGE_AND_THRESHOLDS',
    title: 'BFHL GPS Distance & Accuracy Thresholds',
    description:
      'Maximum allowed distance from alignment (currently configurable via GPS_MAX_DISTANCE_M, default 100 m) and max GPS accuracy (GPS_MAX_ACCURACY_M, default 150 m) need BFHL QA sign-off.',
    currentBehavior:
      'Thresholds are read from environment/project configuration rather than hardcoded.',
    impactedItems: ['GPS accuracy check', 'Chainage proximity check'],
  },
  {
    id: 'LANE_AND_MEDIAN_STRUCTURE',
    category: 'LANE_AND_SIDE_CONFIG',
    title: 'Confirmed Physical Lane & Median Structure',
    description:
      'LHS final and RHS final sheets confirm LHS and RHS sides, while BOQ item 20e (PCC M-15) references "in the median". Exact physical lane codes (e.g. F/L, S/L, Shoulder, Median) for BFHL NH-12 are pending confirmation.',
    currentBehavior:
      'Sides default to LHS & RHS and laneOptions default to configurable carriageway lanes [F/L, S/L, F/L & S/L] on the Project configuration record.',
    impactedItems: ['Side selector', 'Lane selector', 'Overlap detection'],
  },
  {
    id: 'BOQ_ACTIVITY_TYPE_SIGNOFF',
    category: 'ACTIVITY_CLASSIFICATION',
    title: 'Sign-off on Excel Activity Type & Duplicate Short-Name Clarification',
    description:
      'UpdatedBOQ already maps all 24 active items to Main (15) and "Mecellenious" (9, normalized to Miscellaneous). Item 12 (Glass fibre grid) uses short name "CTB" while Item 11 uses "CTSB".',
    currentBehavior:
      'Exact BOQ short names and Main/Miscellaneous groupings are loaded from UpdatedBOQ without inventing classifications.',
    impactedItems: ['Milling1..PCC M-15 dropdown mapping', 'Item 11 CTSB vs Item 12 CTB'],
  },
  {
    id: 'ACTIVITY_MEASUREMENT_RULES',
    category: 'MEASUREMENT_RULES',
    title: 'Design Width & Thickness Constraints per BOQ Activity',
    description:
      'Only a few BOQ lines state explicit thickness/width (e.g. Item 7: 75 mm / 9.5 m; Item 19 BC PMB: 30 mm). Approved layer thickness options and allowed widths for Milling1/2, DBM, BC RAP, SMA, CTSB, GSB, Shoulders, and PCC M-15 need confirmation.',
    currentBehavior:
      'Sqmt uses Length × Width, Cum uses Length × Width × Depth (m), and MT uses Direct Entered Quantity. Unconfirmed dimensions remain editable positive numbers without arbitrary NH-334 defaults.',
    impactedItems: ['All Sqmt and Cum BOQ items'],
  },
  {
    id: 'QUALITY_CHECKLIST_MAPPING',
    category: 'QUALITY_CHECKLISTS',
    title: 'BFHL Activity-Specific Quality Inspection Checklists',
    description:
      'Whether BC/DBM checklists apply identically to BC RAP, BC PMB, DBM RAP, and DBM, and whether separate checklists are required for SMA, CTSB, CTB, GSB, Prime coat, Tack coat, or PCC M-15 is pending confirmation.',
    currentBehavior:
      'Provisional BC checklist applies to BC RAP / BC PMB and provisional DBM checklist applies to DBM RAP / DBM via configurable ChecklistTemplate records; other activities are not forced through BC/DBM checklists.',
    impactedItems: ['BC RAP', 'BC PMB', 'DBM RAP', 'DBM', 'SMA', 'CTSB', 'CTB', 'GSB'],
  },
];
