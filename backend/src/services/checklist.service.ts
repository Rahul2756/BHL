import mongoose from 'mongoose';
import {
  QualityInspectionChecklist,
  ChecklistTemplate,
  DailyWorkEntry,
  Activity,
} from '../models';
import { AuthUserPayload } from '../middleware/auth.middleware';
import { SubmitChecklistInput, UpdateChecklistInput } from '../validators/checklist.validator';
import { KeyedMutex } from '../utils/mutex';
import { formatChainageKmText } from '../utils/quantityCalculator';

export class ChecklistService {
  public static async getChecklistTemplateForEntry(
    user: AuthUserPayload,
    workEntryId: string
  ) {
    if (!mongoose.Types.ObjectId.isValid(workEntryId)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(workEntryId).lean();
    if (!entry || entry.isDeleted) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (user.role === 'team_lead' && entry.teamLeadId.toString() !== user.id) {
      const err = new Error('Forbidden: You can only access checklists for your own entries.');
      (err as any).statusCode = 403;
      throw err;
    }

    const activity = await Activity.findById(entry.activityId).lean();
    const templateKey = activity?.checklistTemplateKey;
    if (!templateKey) {
      return {
        required: false,
        checklistType: null,
        template: null,
        headerData: null,
        existingChecklist: null,
      };
    }

    const template = await ChecklistTemplate.findOne({
      templateKey: templateKey.toUpperCase(),
      isActive: true,
    }).lean();

    if (!template) {
      const err = new Error(`Checklist template "${templateKey}" is not configured.`);
      (err as any).statusCode = 404;
      throw err;
    }

    const existing = await QualityInspectionChecklist.findOne({ workEntryId: entry._id }).lean();

    const fromM = entry.plannedFromChainageM || entry.fromChainageM;
    const toM = entry.plannedToChainageM || entry.toChainageM;
    const headerData = {
      descriptionOfWork: `${entry.activityShortName} — ${entry.boqDescription.slice(0, 120)}`,
      workDate: entry.workDate,
      activityTypes: ['Laying', 'Compaction'],
      layerNumber: '',
      location: 'Baharampore–Farakka Section – NH-12 (West Bengal)',
      fromChainageM: fromM,
      toChainageM: toM,
      chainageText: `Ch. ${formatChainageKmText(fromM)} to Ch. ${formatChainageKmText(toM)}`,
      side: entry.side,
      lane: entry.lane,
    };

    return {
      required: true,
      checklistType: template.templateKey,
      template,
      headerData,
      existingChecklist: existing,
    };
  }

  public static async submitChecklist(
    user: AuthUserPayload,
    workEntryId: string,
    input: SubmitChecklistInput
  ) {
    if (!mongoose.Types.ObjectId.isValid(workEntryId)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(workEntryId);
    if (!entry || entry.isDeleted) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (user.role === 'team_lead' && entry.teamLeadId.toString() !== user.id) {
      const err = new Error('Forbidden: You can only submit checklists for your own entries.');
      (err as any).statusCode = 403;
      throw err;
    }

    const activity = await Activity.findById(entry.activityId).lean();
    if (!activity?.checklistTemplateKey) {
      const err = new Error(`Activity "${entry.activityShortName}" does not use a quality checklist.`);
      (err as any).statusCode = 400;
      throw err;
    }

    if (input.checklistType.toUpperCase() !== activity.checklistTemplateKey.toUpperCase()) {
      const err = new Error(
        `Checklist type "${input.checklistType}" does not match configured template "${activity.checklistTemplateKey}".`
      );
      (err as any).statusCode = 400;
      throw err;
    }

    const template = await ChecklistTemplate.findOne({
      templateKey: activity.checklistTemplateKey.toUpperCase(),
      isActive: true,
    }).lean();

    if (template?.requiresLayerNumber && (!input.headerData.layerNumber || !input.headerData.layerNumber.trim())) {
      const err = new Error(`Layer Number is required for ${template.templateKey} checklist.`);
      (err as any).statusCode = 400;
      throw err;
    }

    const lockKey = `checklist:${workEntryId}`;
    return KeyedMutex.runExclusive(lockKey, async () => {
      const existing = await QualityInspectionChecklist.findOne({ workEntryId: entry._id });
      const completedSections = template?.sections?.map((s) => s.key) || ['LAYING', 'COMPACTION', 'SAFETY'];

      if (existing) {
        if (existing.isCompleted) {
          const err = new Error(
            'A completed checklist already exists for this entry. Use update with editReason.'
          );
          (err as any).statusCode = 409;
          throw err;
        }
        existing.headerData = input.headerData;
        existing.items = input.items.map((it) => ({
          itemCode: it.itemCode,
          section: it.section,
          clauseReference: it.clauseReference || '',
          questionText: it.questionText,
          status: it.status as 'YES' | 'NO' | 'NA',
          remarks: it.remarks || '',
          photos: it.photos || [],
        }));
        existing.completedSections = completedSections;
        existing.submittedById = new mongoose.Types.ObjectId(user.id);
        existing.submittedByName = user.fullName;
        existing.submittedByRole = user.role;
        existing.submittedAt = new Date();
        existing.isCompleted = true;
        await existing.save();

        entry.hasCompletedChecklist = true;
        entry.checklistId = existing._id;
        await entry.save();
        return existing;
      }

      const checklist = await QualityInspectionChecklist.create({
        workEntryId: entry._id,
        projectId: entry.projectId,
        checklistType: input.checklistType.toUpperCase(),
        headerData: input.headerData,
        items: input.items.map((it) => ({
          itemCode: it.itemCode,
          section: it.section,
          clauseReference: it.clauseReference || '',
          questionText: it.questionText,
          status: it.status,
          remarks: it.remarks || '',
          photos: it.photos || [],
        })),
        completedSections,
        submittedById: new mongoose.Types.ObjectId(user.id),
        submittedByName: user.fullName,
        submittedByRole: user.role,
        submittedAt: new Date(),
        isCompleted: true,
        auditTrail: [],
      });

      entry.hasCompletedChecklist = true;
      entry.checklistId = checklist._id;
      await entry.save();

      return checklist;
    });
  }

  public static async updateChecklist(
    user: AuthUserPayload,
    workEntryId: string,
    input: UpdateChecklistInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!mongoose.Types.ObjectId.isValid(workEntryId)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(workEntryId);
    if (!entry || entry.isDeleted) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (user.role === 'team_lead' && entry.teamLeadId.toString() !== user.id) {
      const err = new Error('Forbidden: You can only update checklists for your own entries.');
      (err as any).statusCode = 403;
      throw err;
    }

    const checklist = await QualityInspectionChecklist.findOne({ workEntryId: entry._id });
    if (!checklist) {
      const err = new Error('Checklist not found for this work entry.');
      (err as any).statusCode = 404;
      throw err;
    }

    const revisionNumber = (checklist.auditTrail?.length || 0) + 1;
    checklist.auditTrail.push({
      revisionNumber,
      editedById: new mongoose.Types.ObjectId(user.id),
      editedByName: user.fullName,
      editedByRole: user.role,
      editedAt: new Date(),
      editReason: input.editReason,
      previousHeader: JSON.parse(JSON.stringify(checklist.headerData)),
      previousItems: JSON.parse(JSON.stringify(checklist.items)),
      ipAddress,
      userAgent,
    });

    if (input.headerData) checklist.headerData = input.headerData;
    if (input.items) checklist.items = input.items as any;
    checklist.isCompleted = true;

    await checklist.save();

    if (entry.entryStage === 'COMPLETED') {
      entry.checklistRevisedAfterCompletion = true;
      entry.checklistLastRevisedAt = new Date();
      entry.checklistLastRevisedById = new mongoose.Types.ObjectId(user.id);
      entry.requiresQARecheck = true;
      entry.qaRecheckNotice = `Checklist revised post-completion by ${user.fullName} (${new Date().toISOString()}).`;
      await entry.save();
    }

    return checklist;
  }
}
