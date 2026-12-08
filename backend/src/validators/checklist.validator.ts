import { ChecklistSection } from '../models/ChecklistTemplate';

export interface ChecklistItemInput {
  itemCode: string;
  section: ChecklistSection;
  clauseReference?: string;
  questionText: string;
  status: 'YES' | 'NO' | 'NA' | '';
  remarks?: string;
  photos?: any[];
}

export interface SubmitChecklistInput {
  checklistType: string;
  headerData: {
    descriptionOfWork: string;
    workDate: string;
    activityTypes: string[];
    layerNumber?: string;
    location: string;
    fromChainageM: number;
    toChainageM: number;
    chainageText: string;
    side: string;
    lane: string;
  };
  items: ChecklistItemInput[];
}

export interface UpdateChecklistInput {
  editReason: string;
  headerData?: SubmitChecklistInput['headerData'];
  items?: ChecklistItemInput[];
}

export function validateSubmitChecklistInput(body: any): {
  isValid: boolean;
  error?: string;
  data?: SubmitChecklistInput;
} {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body must be a JSON object.' };
  }
  if (!body.checklistType || typeof body.checklistType !== 'string') {
    return { isValid: false, error: 'checklistType is required.' };
  }
  if (!body.headerData || typeof body.headerData !== 'object') {
    return { isValid: false, error: 'headerData is required.' };
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return { isValid: false, error: 'Checklist must contain at least one item.' };
  }

  for (const it of body.items) {
    if (!['YES', 'NO', 'NA'].includes(it.status)) {
      return {
        isValid: false,
        error: `Checklist item ${it.itemCode} must be answered with YES, NO, or NA.`,
      };
    }
    if ((it.status === 'NO' || it.status === 'NA') && (!it.remarks || String(it.remarks).trim().length < 5)) {
      return {
        isValid: false,
        error: `Checklist item ${it.itemCode} (${it.status}) requires remarks of at least 5 characters.`,
      };
    }
  }

  return {
    isValid: true,
    data: {
      checklistType: body.checklistType.trim().toUpperCase(),
      headerData: body.headerData,
      items: body.items,
    },
  };
}

export function validateUpdateChecklistInput(body: any): {
  isValid: boolean;
  error?: string;
  data?: UpdateChecklistInput;
} {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body must be a JSON object.' };
  }
  const editReason = typeof body.editReason === 'string' ? body.editReason.trim() : '';
  if (editReason.length < 5) {
    return {
      isValid: false,
      error: 'An editReason of at least 5 characters is mandatory when updating a checklist.',
    };
  }
  return {
    isValid: true,
    data: {
      editReason,
      headerData: body.headerData,
      items: body.items,
    },
  };
}
